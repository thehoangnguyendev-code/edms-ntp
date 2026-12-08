package com.eqms;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.auth.TokenService;
import com.eqms.auth.UnauthorizedException;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UsedSignatureTokenRepository;
import com.eqms.service.SignatureTokenConsumptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.any;
import static org.mockito.Mockito.when;

/**
 * Regression coverage for DC-XF-83: a signature JWT must be usable exactly once. Previously
 * validateSigningRules()/requireValidSignatureToken() only checked the token's validity/expiry and
 * that it belonged to the current user -- the same 5-minute-TTL token could be replayed to authorize
 * any number of unrelated GMP actions.
 */
@ExtendWith(MockitoExtension.class)
class SignatureTokenConsumptionServiceTest {

    @Mock private TokenService tokenService;
    @Mock private UsedSignatureTokenRepository usedSignatureTokenRepository;

    @InjectMocks
    private SignatureTokenConsumptionService service;

    private UserAccount user;
    private UUID tokenId;

    @BeforeEach
    void setUp() {
        user = new UserAccount();
        user.setId(UUID.randomUUID());
        tokenId = UUID.randomUUID();

        TokenService.ParsedAccessToken parsed = new TokenService.ParsedAccessToken(
                "signature",
                new AuthenticatedUser(user.getId(), tokenId, "testuser", "USER", java.util.Collections.emptySet())
        );
        when(tokenService.parseSignatureToken(anyString())).thenReturn(Optional.of(parsed));
    }

    @Test
    void requireAndConsume_secondCallWithSameToken_inADifferentTransaction_isRejected() {
        // First use: succeeds, durably records the token.
        UUID returnedId = service.requireAndConsume("raw-jwt", user);
        assertEquals(tokenId, returnedId);

        // Simulate the DB unique constraint rejecting a second, genuinely separate consumption
        // attempt for the same token (a different HTTP request/transaction replaying it) -- no
        // TransactionSynchronizationManager resource is bound outside a real Spring transaction in
        // this unit test, so the repository is hit again exactly like a real replay would be.
        when(usedSignatureTokenRepository.saveAndFlush(any()))
                .thenThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"));

        assertThrows(UnauthorizedException.class, () -> service.requireAndConsume("raw-jwt", user));
    }

    @Test
    void transactionLocalConsumptionIsClearedAtCompletionSoAnotherTransactionCannotReplay() {
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            assertEquals(tokenId, service.requireAndConsume("raw-jwt", user));
            assertEquals(tokenId, service.requireAndConsume("raw-jwt", user));
            org.mockito.Mockito.verify(usedSignatureTokenRepository, org.mockito.Mockito.times(1)).saveAndFlush(any());
            for (var hook : org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations()) {
                hook.afterCompletion(org.springframework.transaction.support.TransactionSynchronization.STATUS_COMMITTED);
            }
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
        when(usedSignatureTokenRepository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("duplicate nonce"));
        assertThrows(UnauthorizedException.class, () -> service.requireAndConsume("raw-jwt", user));
    }

    @Test
    void requiresNewTransactionCannotInheritTheSuspendedTransactionsSignature() {
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            service.requireAndConsume("raw-jwt",user);
            var hooks=org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations();
            hooks.forEach(org.springframework.transaction.support.TransactionSynchronization::suspend);
            try {
                assertThrows(UnauthorizedException.class,()->service.requireAndConsume("raw-jwt",user));
            } finally {hooks.forEach(org.springframework.transaction.support.TransactionSynchronization::resume);}
            assertEquals(tokenId,service.requireAndConsume("raw-jwt",user));
            org.mockito.Mockito.verify(usedSignatureTokenRepository,org.mockito.Mockito.times(1)).saveAndFlush(any());
            hooks.forEach(hook->hook.afterCompletion(org.springframework.transaction.support.TransactionSynchronization.STATUS_COMMITTED));
        } finally {org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();}
    }

    /**
     * SIGNATURE-TOKEN-REPLAY-2026-11-12: with a real repository the id is assigned by the code, so save() did a merge and a second use raised nothing; the mock above
     * hid it. A token whose row exists is refused before anything is written, and a use that loses a race at the insert is refused too.
     */
    @Test
    void aTokenWhoseRowAlreadyExistsIsRefusedAndNothingIsWritten() {
        when(usedSignatureTokenRepository.existsById(tokenId)).thenReturn(true);

        assertThrows(UnauthorizedException.class, () -> service.requireAndConsume("raw-jwt", user));
        org.mockito.Mockito.verify(usedSignatureTokenRepository, org.mockito.Mockito.never()).saveAndFlush(any());
    }

    @Test
    void theFirstUseIsWrittenWithAFlushedInsert() {
        assertEquals(tokenId, service.requireAndConsume("raw-jwt", user));
        org.mockito.Mockito.verify(usedSignatureTokenRepository).existsById(tokenId);
        org.mockito.Mockito.verify(usedSignatureTokenRepository).saveAndFlush(any());
    }

    @Test
    void aDatabaseRuleBrokenByTheSignedChangeIsNotReportedAsAUsedSignature() {
        org.mockito.Mockito.doThrow(new DataIntegrityViolationException("violates check constraint"))
                .when(usedSignatureTokenRepository).flush();

        assertThrows(DataIntegrityViolationException.class, () -> service.requireAndConsume("raw-jwt", user));
        org.mockito.Mockito.verify(usedSignatureTokenRepository, org.mockito.Mockito.never()).saveAndFlush(any());
    }

    @Test
    void requireAndConsume_tokenBelongingToDifferentUser_isRejected() {
        UserAccount otherUser = new UserAccount();
        otherUser.setId(UUID.randomUUID());

        assertThrows(UnauthorizedException.class, () -> service.requireAndConsume("raw-jwt", otherUser));
    }

    @Test
    void requireAndConsume_invalidToken_isRejected() {
        when(tokenService.parseSignatureToken("bad-token")).thenReturn(Optional.empty());

        assertThrows(UnauthorizedException.class, () -> service.requireAndConsume("bad-token", user));
    }
}
