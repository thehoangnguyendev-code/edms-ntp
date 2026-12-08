package com.eqms.service;

import com.eqms.auth.TokenService;
import com.eqms.auth.UnauthorizedException;
import com.eqms.entity.UsedSignatureToken;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UsedSignatureTokenRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.UUID;

/**
 * Single, shared choke point for consuming an Electronic Signature JWT (DC-XF-83). Previously
 * DocumentService, RevisionService, ControlledCopyService, and ElectronicSignatureService each had
 * their own copy of "parse token, check it belongs to the current user" -- none of them recorded
 * that the token had actually been used, so the same 5-minute-TTL token could be replayed to
 * authorize any number of unrelated GMP actions until it expired. This service parses once, confirms
 * ownership, then atomically inserts the token's unique "sid" claim into used_signature_tokens; a
 * second attempt to use the same token hits the primary key and is rejected.
 */
@Service
public class SignatureTokenConsumptionService {

    private final TokenService tokenService;
    private final UsedSignatureTokenRepository usedSignatureTokenRepository;
    /**
     * SIGNATURE-TOKEN-REPLAY-2026-11-12: a token is used once. This switch exists only so the check can be turned off at once if a screen is found that reuses a token across two
     * requests (that screen is then corrected); it is on by default and is not a setting an administrator is meant to change.
     */
    @org.springframework.beans.factory.annotation.Value("${app.security.signature-token-single-use:true}")
    private boolean singleUse = true;

    public SignatureTokenConsumptionService(
            TokenService tokenService,
            UsedSignatureTokenRepository usedSignatureTokenRepository
    ) {
        this.tokenService = tokenService;
        this.usedSignatureTokenRepository = usedSignatureTokenRepository;
    }

    /**
     * Parses, validates ownership, and permanently consumes a signature token in one call. Returns
     * the token's unique id (previously misused elsewhere as a "session id" -- it is really a
     * per-token nonce) for callers that still want to reference it in audit trail entries.
     *
     * <p>Several existing action methods (e.g. ControlledCopyService.cancel/recall/print) validate
     * the signature token once at the top of the method and then pass the very same raw token a
     * second time into ElectronicSignatureService.createEntitySignature(...), which independently
     * validates it again -- both calls are part of the SAME action/transaction, not a replay. To
     * keep that existing call pattern working without weakening replay protection, consumption is
     * tracked per-transaction via Spring's TransactionSynchronizationManager: the first call within
     * a transaction durably records the token in used_signature_tokens; a second call for the same
     * token within that same transaction is treated as idempotent (no error, no duplicate insert).
     * A genuinely different transaction/request reusing the token still hits the DB unique
     * constraint and is rejected.</p>
     */
    @Transactional
    public UUID requireAndConsume(String rawToken, UserAccount currentUser) {
        if (!StringUtils.hasText(rawToken)) {
            throw new IllegalArgumentException("Electronic signature is required");
        }
        var parsed = tokenService.parseSignatureToken(rawToken)
                .orElseThrow(() -> new UnauthorizedException("Electronic signature is invalid or expired"));
        if (currentUser == null || !parsed.principal().userId().equals(currentUser.getId())) {
            throw new UnauthorizedException("Electronic signature must belong to the current user");
        }
        UUID tokenId = parsed.principal().sessionId();
        String txResourceKey = "signature-token-consumed:" + tokenId;
        String suspendedResourceKey = "signature-token-suspended:" + tokenId;
        if (TransactionSynchronizationManager.hasResource(suspendedResourceKey)) {
            throw new UnauthorizedException("This electronic signature belongs to a different transaction");
        }
        if (TransactionSynchronizationManager.hasResource(txResourceKey)) {
            return tokenId;
        }
        // The id of the token is assigned by the code, so save() alone does a merge (read, then update): a second use of the same token would update the row and raise nothing.
        // The row is looked for first, and written with a real insert that is flushed here, so that a second use in another request, or at the same moment, is refused.
        if (singleUse && usedSignatureTokenRepository.existsById(tokenId)) {
            throw new UnauthorizedException("This electronic signature has already been used and cannot be reused");
        }
        // What the signed action has already changed is written first: a database rule it breaks is then reported as that data error, and only a failing insert of the token means reuse.
        usedSignatureTokenRepository.flush();
        try {
            usedSignatureTokenRepository.saveAndFlush(new UsedSignatureToken(tokenId, currentUser, Instant.now()));
        } catch (DataIntegrityViolationException alreadyUsed) {
            throw new UnauthorizedException("This electronic signature has already been used and cannot be reused");
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            Object owner = new Object();
            TransactionSynchronizationManager.bindResource(txResourceKey, owner);
            TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization() {
                @Override
                public void suspend() {
                    TransactionSynchronizationManager.unbindResourceIfPossible(txResourceKey);
                    TransactionSynchronizationManager.bindResource(suspendedResourceKey, owner);
                }

                @Override
                public void resume() {
                    TransactionSynchronizationManager.unbindResourceIfPossible(suspendedResourceKey);
                    TransactionSynchronizationManager.bindResource(txResourceKey, owner);
                }

                @Override
                public void afterCompletion(int status) {
                    if (TransactionSynchronizationManager.getResource(txResourceKey) == owner) {
                        TransactionSynchronizationManager.unbindResourceIfPossible(txResourceKey);
                    }
                    if (TransactionSynchronizationManager.getResource(suspendedResourceKey) == owner) {
                        TransactionSynchronizationManager.unbindResourceIfPossible(suspendedResourceKey);
                    }
                }
            });
        }
        return tokenId;
    }

    /**
     * Validates ownership and that the token has not already been consumed, WITHOUT consuming it.
     * DC-XF-84: for actions accepted immediately but only actually signed later on an async worker
     * (Publishing Workspace's queue), calling this at accept time rejects an already-invalid/expired/
     * replayed token immediately instead of only discovering it minutes later when the worker finally
     * runs -- closing the "user thinks the signed command was accepted, but it silently fails later"
     * gap. This does not solve the token still expiring during a long queue wait or a backend restart
     * before the worker consumes it for real (that needs a persisted "signed intent" decoupled from
     * the JWT's own short TTL, which is a larger contract change tracked separately) -- it only moves
     * the obviously-already-bad-token case to fail fast.
     */
    @Transactional(readOnly = true)
    public void requireValidWithoutConsuming(String rawToken, UserAccount currentUser) {
        if (!StringUtils.hasText(rawToken)) {
            throw new IllegalArgumentException("Electronic signature is required");
        }
        var parsed = tokenService.parseSignatureToken(rawToken)
                .orElseThrow(() -> new UnauthorizedException("Electronic signature is invalid or expired"));
        if (currentUser == null || !parsed.principal().userId().equals(currentUser.getId())) {
            throw new UnauthorizedException("Electronic signature must belong to the current user");
        }
        if (usedSignatureTokenRepository.existsById(parsed.principal().sessionId())) {
            throw new UnauthorizedException("This electronic signature has already been used and cannot be reused");
        }
    }
}
