package com.eqms.service;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.auth.CurrentUserService;
import com.eqms.auth.TokenService;
import com.eqms.auth.TotpService;
import com.eqms.auth.UnauthorizedException;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.dto.auth.*;
import com.eqms.dto.user.UserManagementResponse;
import com.eqms.entity.*;
import com.eqms.repository.*;
import com.eqms.util.NotificationPreferenceUtils;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class AuthService {

    private static final SecureRandom RANDOM = new SecureRandom();
    public static final String TRUSTED_DEVICE_COOKIE = "trustedDeviceToken";
    private static final long TRUSTED_DEVICE_TTL_SECONDS = 8 * 60 * 60;

    private final UserAccountRepository userRepository;
    private final AuthSessionRepository sessionRepository;
    private final LoginChallengeRepository challengeRepository;
    private final MfaFactorRepository mfaFactorRepository;
    private final MfaTrustedDeviceRepository mfaTrustedDeviceRepository;
    private final RoleDefinitionRepository roleDefinitionRepository;
    private final PermissionEvaluationService permissionEvaluationService;
    private final TokenService tokenService;
    private final TotpService totpService;
    private final PasswordEncoder passwordEncoder;
    private final AuthAuditService auditService;
    private final AuditTrailService trailService;
    private final CurrentUserService currentUserService;
    private final UserManagementService userManagementService;
    private final SystemConfigurationService systemConfigurationService;
    private final EmailService emailService;
    private final NotificationDispatcher notificationDispatcher;
    private final ObjectMapper objectMapper;
    private final long accessTokenTtlMinutes;
    private final long refreshTokenTtlDays;
    private final long loginChallengeTtlMinutes;
    private final long signatureTokenTtlMinutes;

    /** The request of a person who forgot the password, to the people who reset passwords (DEC-SEC-2026-12-03-06). */
    public static final String PASSWORD_RESET_REQUESTED = "security.password_reset_requested";

    private ConcurrentSessionService concurrentSessions;
    private EmailVerificationService emailVerification;

    public AuthService(
            UserAccountRepository userRepository,
            AuthSessionRepository sessionRepository,
            LoginChallengeRepository challengeRepository,
            MfaFactorRepository mfaFactorRepository,
            MfaTrustedDeviceRepository mfaTrustedDeviceRepository,
            RoleDefinitionRepository roleDefinitionRepository,
            PermissionEvaluationService permissionEvaluationService,
            TokenService tokenService,
            TotpService totpService,
            PasswordEncoder passwordEncoder,
            AuthAuditService auditService,
            AuditTrailService trailService,
            CurrentUserService currentUserService,
            UserManagementService userManagementService,
            SystemConfigurationService systemConfigurationService,
            EmailService emailService,
            NotificationDispatcher notificationDispatcher,
            ObjectMapper objectMapper,
            @Value("${app.auth.access-token-ttl-minutes}") long accessTokenTtlMinutes,
            @Value("${app.auth.refresh-token-ttl-days}") long refreshTokenTtlDays,
            @Value("${app.auth.login-challenge-ttl-minutes}") long loginChallengeTtlMinutes,
            @Value("${app.auth.signature-token-ttl-minutes}") long signatureTokenTtlMinutes
    ) {
        this.userRepository = userRepository;
        this.sessionRepository = sessionRepository;
        this.challengeRepository = challengeRepository;
        this.mfaFactorRepository = mfaFactorRepository;
        this.mfaTrustedDeviceRepository = mfaTrustedDeviceRepository;
        this.roleDefinitionRepository = roleDefinitionRepository;
        this.permissionEvaluationService = permissionEvaluationService;
        this.tokenService = tokenService;
        this.totpService = totpService;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.trailService = trailService;
        this.currentUserService = currentUserService;
        this.userManagementService = userManagementService;
        this.systemConfigurationService = systemConfigurationService;
        this.emailService = emailService;
        this.notificationDispatcher = notificationDispatcher;
        this.objectMapper = objectMapper;
        this.accessTokenTtlMinutes = accessTokenTtlMinutes;
        this.refreshTokenTtlDays = refreshTokenTtlDays;
        this.loginChallengeTtlMinutes = loginChallengeTtlMinutes;
        this.signatureTokenTtlMinutes = signatureTokenTtlMinutes;
    }

    // noRollbackFor is required here: a wrong password is an expected business outcome, not a
    // technical failure, and handleFailedLogin()'s failedLoginCount/lockedUntil writes (plus the
    // audit/trail log entries) exist specifically to persist despite this method throwing --
    // without this, @Transactional's default rollback-on-RuntimeException silently discarded
    // every failed-attempt counter increment, so account lockout could never actually trigger
    // (found while live-verifying the new security.account_locked notification wiring).
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public Object login(LoginRequest request, HttpServletRequest httpRequest) {
        Optional<UserAccount> found = findActiveUserByIdentifier(request.identifier());
        if (found.isEmpty()) {
            // Same work as a wrong password: without it an unknown name answered in about 9 ms and a known
            // name in about 110 ms (the password hash), so the time alone told whether the account exists
            // (API review 2026-11-21, owner decision: keep the messages, equalise the time).
            passwordEncoder.matches(request.password() == null ? "" : request.password(), timingEqualisationHash());
            recordUnknownAccountAttempt(request.identifier(), httpRequest);
            throw new UnauthorizedException("Username or email not found");
        }
        UserAccount user = found.get();

        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now())) {
            throw new UnauthorizedException("Account is locked. Please contact administrator.");
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new UnauthorizedException(handleFailedLogin(user, httpRequest));
        }

        // A successful primary-password login starts a new consecutive-failure
        // window.  Persist this reset before any subsequent authentication
        // work so the next bad password is counted from zero again.
        resetLoginFailures(user);
        user.setLastLoginAt(Instant.now());

        boolean hasAppMfa = hasAppMfa(user);
        boolean hasEmailMfa = user.isMfaEmailFallbackEnabled();

        // Challenge MFA only when at least one verification method is available.
        // If both app and email fallback are disabled, the user logs in directly.
        boolean shouldEnforceMfa = hasAppMfa || hasEmailMfa;

        if (shouldEnforceMfa) {
            if (user.isMfaRememberDeviceEnabled() && hasValidTrustedDevice(user, httpRequest)) {
                AuthSession trustedSession = createSession(user, httpRequest, null);
                trailService.logAs(
                        user,
                        "SESSION",
                        "Authentication Session",
                        trustedSession.getId(),
                        "LOGIN",
                        null,
                        "ACTIVE",
                        "Login successful via trusted device"
                );
                auditService.log("login_trusted_device_bypass", user, Map.of(), clientIp(httpRequest), userAgent(httpRequest));
                return buildAuthResponse(user, trustedSession);
            }
            List<String> availableMethods = new java.util.ArrayList<>();
            if (hasAppMfa) {
                availableMethods.add("app");
            }
            if (hasEmailMfa) {
                availableMethods.add("email");
            }
            return createLoginChallenge(user, availableMethods, httpRequest);
        }

        AuthSession session = createSession(user, httpRequest, null);
        trailService.logAs(
                user,
                "SESSION",
                "Authentication Session",
                session.getId(),
                "LOGIN",
                null,
                "ACTIVE",
                "Login successful"
        );
        return buildAuthResponse(user, session);
    }

    // noRollbackFor: a wrong code is an expected outcome; its failure counter, lockout and audit entries must persist although this method throws.
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public MfaVerificationOutcome verifyMfa(VerifyMfaRequest request, HttpServletRequest httpRequest) {
        LoginChallenge challenge = challengeRepository.findByMfaTokenHash(tokenService.hashToken(request.mfaToken()))
                .orElseThrow(() -> new UnauthorizedException("MFA challenge not found or expired"));

        if (challenge.getConsumedAt() != null || challenge.isExpired()) {
            throw new UnauthorizedException("MFA challenge expired");
        }

        UserAccount user = challenge.getUser();
        if (challenge.getSessionId() != null) {
            // A challenge made to unlock a session cannot sign anybody in.
            throw new UnauthorizedException("MFA challenge not found or expired");
        }
        rejectLockedAccount(user);
        String method = request.method().toLowerCase(Locale.ROOT);

        if (!otpMatches(user, challenge, method, request.otp())) {
            throw failedVerificationCode(user, challenge, method, httpRequest, "mfa_verification_failed",
                    () -> trailService.logAs(
                            user,
                            "USER",
                            user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName(),
                            user.getId(),
                            "LOGIN",
                            null,
                            "REVOKED",
                            "Verification code is incorrect (" + method + ")"
                    ));
        }

        challenge.setConsumedAt(Instant.now());
        AuthSession session = createSession(user, httpRequest, null);
        // MFA completion is also a successful login.  Keep this explicit so
        // every authentication path resets the consecutive failed-login
        // counter, including users who complete a challenge after a password
        // attempt.
        resetLoginFailures(user);
        user.setLastLoginAt(Instant.now());
        trailService.logAs(
                user,
                "SESSION",
                "Authentication Session",
                session.getId(),
                "LOGIN",
                null,
                "ACTIVE",
                "MFA verification successful"
        );
        String trustedDeviceToken = null;
        if (Boolean.TRUE.equals(request.rememberDevice()) && user.isMfaRememberDeviceEnabled()) {
            trustedDeviceToken = registerTrustedDevice(user, httpRequest);
            auditService.log("trusted_device_issued", user, Map.of(), clientIp(httpRequest), userAgent(httpRequest));
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "ISSUE_TRUSTED_DEVICE",
                    null,
                    null,
                    "Trusted device issued for MFA bypass"
            );
        }
        return new MfaVerificationOutcome(buildAuthResponse(user, session), trustedDeviceToken);
    }

    // noRollbackFor: ending a session that reached its maximum duration must stay although the refresh is refused.
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public AuthResponse refresh(RefreshRequest request, HttpServletRequest httpRequest) {
        String refreshToken = null;
        if (request != null && request.refreshToken() != null && !request.refreshToken().isBlank()) {
            refreshToken = request.refreshToken();
        } else if (httpRequest.getCookies() != null) {
            for (jakarta.servlet.http.Cookie cookie : httpRequest.getCookies()) {
                if ("refreshToken".equals(cookie.getName())) {
                    refreshToken = cookie.getValue();
                    break;
                }
            }
        }

        if (refreshToken == null || refreshToken.isBlank()) {
            throw new UnauthorizedException("Refresh token is missing");
        }

        AuthSession session = sessionRepository.findByRefreshTokenHash(tokenService.hashToken(refreshToken))
                .orElseThrow(() -> new UnauthorizedException("Refresh token is invalid"));
        if (AuthSession.REVOKED_CONCURRENT_LIMIT.equals(session.getRevokedReason())) {
            throw new UnauthorizedException(ConcurrentSessionService.MESSAGE, ConcurrentSessionService.REVOKED_CODE);
        }
        if (AuthSession.REVOKED_MAX_LIFETIME.equals(session.getRevokedReason())) {
            throw new UnauthorizedException(AuthSession.MAX_LIFETIME_MESSAGE, AuthSession.MAX_LIFETIME_CODE);
        }
        Instant checkedAt = Instant.now();
        if (session.getRevokedAt() == null && session.hasReachedMaxLifetime(systemConfigurationService.getSessionMaxLifetimeHours(), checkedAt)) {
            endAtMaxLifetime(session, checkedAt);
            throw new UnauthorizedException(AuthSession.MAX_LIFETIME_MESSAGE, AuthSession.MAX_LIFETIME_CODE);
        }
        if (!session.isActive()) {
            throw new UnauthorizedException("Refresh token expired or revoked");
        }

        String newRefreshToken = tokenService.createRefreshToken();
        session.setRefreshTokenHash(tokenService.hashToken(newRefreshToken));
        session.setLastActivityAt(Instant.now());
        session.setExpiresAt(Instant.now().plusSeconds(refreshTokenTtlDays * 24 * 60 * 60));

        UserAccount user = session.getUser();
        auditService.log(
                "session_refresh",
                user,
                auditDetails("sessionId", session.getId()),
                clientIp(httpRequest),
                userAgent(httpRequest)
        );
        return new AuthResponse(
                toAuthUserResponse(user, session.getId()),
                tokenService.createAccessToken(user, session.getId()),
                newRefreshToken,
                accessTokenTtlMinutes * 60
        );
    }

    private void endAtMaxLifetime(AuthSession session, Instant now) {
        if (sessionRepository.revokeIfOpen(session.getId(), now, AuthSession.REVOKED_MAX_LIFETIME) != 1) {
            return;
        }
        String previousStatus = String.valueOf(session.getStatus());
        session.setRevokedAt(now);
        session.setRevokedReason(AuthSession.REVOKED_MAX_LIFETIME);
        session.setStatus(AuthSession.SessionStatus.EXPIRED);
        session.setCurrentSession(false);
        trailService.logAs(session.getUser(), "SESSION", "Session", session.getId(), "SESSION_ENDED_MAX_LIFETIME",
                previousStatus, "EXPIRED", "Session ended: maximum session duration reached");
    }

    @Transactional
    public void logout(LogoutRequest request, HttpServletRequest httpRequest) {
        AuthSession logoutSession = null;
        String refreshToken = request != null ? request.refreshToken() : null;
        if (refreshToken == null || refreshToken.isBlank()) {
            refreshToken = readCookie(httpRequest, "refreshToken");
        }
        if (refreshToken != null && !refreshToken.isBlank()) {
            logoutSession = sessionRepository.findByRefreshTokenHash(tokenService.hashToken(refreshToken))
                    .map(session -> {
                        session.setRevokedAt(Instant.now());
                        session.setCurrentSession(false);
                        return session;
                    })
                    .orElse(null);
        }

        try {
            AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
            logoutSession = sessionRepository.findById(principal.sessionId())
                    .map(session -> {
                        session.setRevokedAt(Instant.now());
                        session.setCurrentSession(false);
                        return session;
                    })
                    .orElse(logoutSession);
        } catch (UnauthorizedException ignored) {
            // Logout should still succeed even when the access token is already absent or expired.
        }

        if (logoutSession != null) {
            UserAccount actor = null;
            try {
                actor = currentUserService.requireCurrentUser();
            } catch (UnauthorizedException ignored) {
                actor = logoutSession.getUser();
            }
            trailService.logAs(
                    actor,
                    "SESSION",
                    "Authentication Session",
                    logoutSession.getId(),
                    "LOGOUT",
                    "ACTIVE",
                    "REVOKED",
                    "User logged out"
            );
        }
    }

    /**
     * Unlocks an idle-locked session. The password comes first; when the account uses a second factor (the same test as signing in) and the
     * administrator has not switched the code off for unlocking, a correct password
     * does not unlock: it returns a challenge that belongs to this session, and {@link #verifyReauthenticationMfa} unlocks it. A wrong password counts toward
     * the same account lockout as at sign-in, and every wrong entry is written to the Audit Trail.
     */
    // noRollbackFor: see login().
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public Object reauthenticate(ReauthenticateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        UserAccount user = currentUserService.requireCurrentUser();
        AuthSession session = sessionRepository.findById(principal.sessionId())
                .orElseThrow(() -> new UnauthorizedException("Session not found"));

        if (session.getStatus() != AuthSession.SessionStatus.LOCKED) {
            throw new UnauthorizedException("Session is not locked");
        }
        rejectLockedAccount(user);

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            session.setFailedReauthCount(session.getFailedReauthCount() + 1);
            String message = registerFailedAttempt(user, httpRequest, "Password", () -> {
                auditService.log(
                        "session_reauth_failed",
                        user,
                        auditDetails("sessionId", session.getId(), "factor", "password", "failedReauthCount", session.getFailedReauthCount()),
                        clientIp(httpRequest),
                        userAgent(httpRequest)
                );
                trailService.logSafely("SESSION", "Session", session.getId(), "SESSION_REAUTH_FAILED", null, null, "Password re-authentication failed");
            });
            revokeSessionIfAccountLockedOut(user, session, httpRequest);
            throw new UnauthorizedException(message);
        }

        List<String> methods = availableMfaMethods(user);
        boolean codeSwitchedOff = !methods.isEmpty() && systemConfigurationService.isUnlockCodeSwitchedOff();
        if (!methods.isEmpty() && !codeSwitchedOff) {
            auditService.log("session_reauth_password_verified", user, auditDetails("sessionId", session.getId(), "methods", methods), clientIp(httpRequest), userAgent(httpRequest));
            trailService.logSafely("SESSION", "Session", session.getId(), "SESSION_REAUTH_PASSWORD_VERIFIED", "LOCKED", "LOCKED", "Password verified; verification code required to unlock");
            return createLoginChallenge(user, methods, httpRequest, session.getId());
        }
        return completeReauthentication(user, session, httpRequest, codeSwitchedOff
                ? "Session re-authenticated with password only: the verification code on unlock is switched off"
                : "Session re-authenticated successfully");
    }

    /** The second step of unlocking: the code of the challenge that the correct password returned. */
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public AuthResponse verifyReauthenticationMfa(VerifyMfaRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        UserAccount user = currentUserService.requireCurrentUser();
        AuthSession session = sessionRepository.findById(principal.sessionId())
                .orElseThrow(() -> new UnauthorizedException("Session not found"));
        if (session.getStatus() != AuthSession.SessionStatus.LOCKED) {
            throw new UnauthorizedException("Session is not locked");
        }
        rejectLockedAccount(user);

        LoginChallenge challenge = challengeRepository.findByMfaTokenHash(tokenService.hashToken(request.mfaToken()))
                .orElseThrow(() -> new UnauthorizedException("MFA challenge not found or expired"));
        if (challenge.getConsumedAt() != null || challenge.isExpired()
                || !session.getId().equals(challenge.getSessionId())
                || !user.getId().equals(challenge.getUser().getId())) {
            throw new UnauthorizedException("MFA challenge not found or expired");
        }

        String method = request.method().toLowerCase(Locale.ROOT);
        if (!otpMatches(user, challenge, method, request.otp())) {
            session.setFailedReauthCount(session.getFailedReauthCount() + 1);
            UnauthorizedException failure = failedVerificationCode(user, challenge, method, httpRequest, "session_reauth_failed",
                    () -> trailService.logSafely("SESSION", "Session", session.getId(), "SESSION_REAUTH_FAILED", null, null,
                            "Verification code re-authentication failed (" + method + ")"));
            revokeSessionIfAccountLockedOut(user, session, httpRequest);
            throw failure;
        }

        challenge.setConsumedAt(Instant.now());
        return completeReauthentication(user, session, httpRequest, "Session re-authenticated with password and verification code");
    }

    private AuthResponse completeReauthentication(UserAccount user, AuthSession session, HttpServletRequest httpRequest, String detail) {
        resetLoginFailures(user);
        session.setStatus(AuthSession.SessionStatus.ACTIVE);
        session.setLockedAt(null);
        session.setFailedReauthCount(0);
        session.setLastActivityAt(Instant.now());
        session.setRevokedAt(null);
        session.setCurrentSession(true);
        String newRefreshToken = tokenService.createRefreshToken();
        session.setRefreshTokenHash(tokenService.hashToken(newRefreshToken));
        session.setExpiresAt(Instant.now().plusSeconds(refreshTokenTtlDays * 24 * 60 * 60));
        auditService.log(
                "session_reauth_success",
                user,
                auditDetails("sessionId", session.getId()),
                clientIp(httpRequest),
                userAgent(httpRequest)
        );
        trailService.logSafely("SESSION", "Session", session.getId(), "SESSION_REAUTH_SUCCESS", "LOCKED", "ACTIVE", detail);
        return new AuthResponse(
                toAuthUserResponse(user, session.getId()),
                tokenService.createAccessToken(user, session.getId()),
                newRefreshToken,
                accessTokenTtlMinutes * 60
        );
    }

    /** An account that the failed attempts have locked cannot unlock a session or give a code: the same refusal as at sign-in. */
    private void rejectLockedAccount(UserAccount user) {
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now())) {
            throw new UnauthorizedException("Account is locked. Please contact administrator.");
        }
    }

    /** When the wrong entry was the one that locked the account, the session it was made on ends too. */
    private void revokeSessionIfAccountLockedOut(UserAccount user, AuthSession session, HttpServletRequest httpRequest) {
        if (user.getLockedUntil() == null || !user.getLockedUntil().isAfter(Instant.now())) {
            return;
        }
        session.setRevokedAt(Instant.now());
        session.setStatus(AuthSession.SessionStatus.REVOKED);
        session.setCurrentSession(false);
        auditService.log("session_revoked_after_lockout", user, auditDetails("sessionId", session.getId()), clientIp(httpRequest), userAgent(httpRequest));
        trailService.logSafely("SESSION", "Session", session.getId(), "SESSION_REVOKED", "LOCKED", "REVOKED", "Session ended: the account was locked after too many failed attempts");
    }

    /** The wrong password made when signing was the one that locked the account: the session it was made on ends too. */
    private void endSessionIfAccountLockedOut(UserAccount user, HttpServletRequest httpRequest) {
        if (user.getLockedUntil() == null || !user.getLockedUntil().isAfter(Instant.now())) {
            return;
        }
        var principal = currentUserService.requireAuthenticatedPrincipal();
        sessionRepository.findById(principal.sessionId()).ifPresent(session -> revokeSessionIfAccountLockedOut(user, session, httpRequest));
    }

    private boolean hasAppMfa(UserAccount user) {
        return user.isMfaEnabled() && mfaFactorRepository.findAllByUserIdAndEnabledTrue(user.getId()).stream().anyMatch(f -> MfaMethod.app.equals(f.getMethod()));
    }

    /** The second-factor methods this account can use; empty when it uses none. The same test as signing in. */
    private List<String> availableMfaMethods(UserAccount user) {
        List<String> methods = new java.util.ArrayList<>();
        if (hasAppMfa(user)) {
            methods.add("app");
        }
        if (user.isMfaEmailFallbackEnabled()) {
            methods.add("email");
        }
        return methods;
    }

    private boolean otpMatches(UserAccount user, LoginChallenge challenge, String method, String otp) {
        if ("email".equals(method)) {
            return challenge.getOtpHash() != null && passwordEncoder.matches(otp, challenge.getOtpHash());
        }
        if ("app".equals(method)) {
            MfaFactor factor = mfaFactorRepository.findByUserIdAndMethod(user.getId(), MfaMethod.app)
                    .orElseThrow(() -> new UnauthorizedException("Authenticator app is not configured"));
            return factor.isEnabled() && totpService.verify(factor.getSecretEncrypted(), otp);
        }
        throw new IllegalArgumentException("Unsupported MFA method: " + method);
    }

    /**
     * A wrong verification code: it counts toward the same account lockout as a wrong password, and is written to the Audit Trail with the method and the number of
     * the attempt on this challenge. {@code trailEntry} writes the entry of the Audit Trail that belongs to the flow (sign-in or unlock).
     */
    private UnauthorizedException failedVerificationCode(UserAccount user, LoginChallenge challenge, String method, HttpServletRequest request, String auditAction, Runnable trailEntry) {
        challenge.setAttemptCount(challenge.getAttemptCount() + 1);
        String message = registerFailedAttempt(user, request, "Verification code", () -> {
            auditService.log(auditAction, user, auditDetails("username", user.getUsername(), "factor", "verification_code", "method", method, "attempt", challenge.getAttemptCount()),
                    clientIp(request), userAgent(request));
            trailEntry.run();
        });
        return new UnauthorizedException(message);
    }

    @Transactional
    public void touchSession(HttpServletRequest httpRequest) {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        AuthSession session = sessionRepository.findById(principal.sessionId())
                .orElseThrow(() -> new UnauthorizedException("Session not found"));

        if (session.getRevokedAt() != null || session.getStatus() == AuthSession.SessionStatus.REVOKED) {
            throw new UnauthorizedException("Session revoked");
        }

        if (session.getStatus() == AuthSession.SessionStatus.EXPIRED) {
            throw new UnauthorizedException("Session expired");
        }

        if (session.getStatus() == AuthSession.SessionStatus.LOCKED) {
            throw new UnauthorizedException("Session locked");
        }

        Instant now = Instant.now();
        session.setStatus(AuthSession.SessionStatus.ACTIVE);
        session.setLastActivityAt(now);
        session.setCurrentSession(true);
        // a session made before the application sent its device (or by a browser that learned more since) gets the precise name
        String device = com.eqms.util.DeviceDescriptions.sentBy(httpRequest);
        if (device != null && !device.equals(session.getDeviceName())) {
            session.setDeviceName(device);
        }
    }

    @Transactional(readOnly = true)
    public UserManagementResponse me() {
        UserAccount user = currentUserService.requireCurrentUser();
        return userManagementService.getUser(user.getId());
    }

    @Transactional
    public UserProfileResponse updateProfile(UpdateProfileRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        String oldFullName = user.getFullName();
        String oldEmail = user.getEmail();
        String oldPhone = user.getPhone();
        String oldAvatar = user.getAvatar();
        List<AuditTrailChangeResponse> changes = new java.util.ArrayList<>();

        // A person does not rename themselves: the full name is the one printed on their electronic signatures and in the Audit Trail, and it is
        // kept by the administrator of the accounts (User Management). The same name sent back is accepted.
        if (request.fullName() != null && !request.fullName().isBlank() && !equalsIgnoringNull(oldFullName, request.fullName().trim())) {
            throw new IllegalArgumentException("Your full name is changed by the administrator of the accounts");
        }
        if (request.phone() != null) {
            String newPhone = request.phone().trim();
            if (!equalsIgnoringNull(oldPhone, newPhone)) {
                changes.add(new AuditTrailChangeResponse("Phone", oldPhone, newPhone));
            }
            user.setPhone(newPhone);
        }
        if (request.avatar() != null) {
            String newAvatar = request.avatar().trim();
            if (!equalsIgnoringNull(oldAvatar, newAvatar)) {
                // Never log the raw base64 image payload (can be hundreds of KB) into the audit
                // trail -- it would permanently duplicate the image into audit_log_changes on
                // every change and render as an unreadable wall of text in the Audit Trail UI.
                // Record only that a change occurred.
                changes.add(new AuditTrailChangeResponse("Avatar",
                        oldAvatar == null ? "(none)" : "(previous image)",
                        newAvatar.isEmpty() ? "(none)" : "(new image)"));
            }
            user.setAvatar(newAvatar);
        }
        if (request.email() != null && !request.email().isBlank()) {
            String normalizedEmail = request.email().trim();
            userRepository.findByEmail(normalizedEmail)
                    .filter(existing -> !existing.getId().equals(user.getId()))
                    .ifPresent(existing -> {
                        throw new IllegalArgumentException("Email is already in use by another account");
                    });
            boolean emailChanged = !equalsIgnoringNull(oldEmail, normalizedEmail);
            if (emailChanged) {
                requireOwnCredentials(user, request.username(), request.password());
                changes.add(new AuditTrailChangeResponse("Email", oldEmail, normalizedEmail));
            }
            user.setEmail(normalizedEmail);
            // the new address is not verified until the person presses the button of the e-mail sent to it (DEC-SEC-2026-12-03-02)
            if (emailChanged && emailVerification != null) {
                emailVerification.addressChanged(user, normalizedEmail);
            }
        }

        if (!changes.isEmpty()) {
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "UPDATE_PROFILE",
                    null,
                    null,
                    "User profile updated",
                    changes
            );
        }
        return toUserProfileResponse(user, currentUserService.requireAuthenticatedPrincipal().sessionId());
    }

    /**
     * The person proves it is them before the e-mail address changes: their own username (not someone else's) and their password.
     * A wrong pair is a 400, not a 401, which would read as "the session ended"; attempts are limited with the password change (RateLimitFilter).
     */
    private void requireOwnCredentials(UserAccount user, String username, String password) {
        if (username == null || username.isBlank() || password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Enter your username and password to change the e-mail address");
        }
        if (!username.trim().equalsIgnoreCase(user.getUsername()) || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new IllegalArgumentException("The username or password is not right");
        }
    }

    @Transactional
    public AuthUserResponse updateNotificationSettings(UpdateNotificationSettingsRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        boolean changed = false;
        boolean emailBefore = user.isEmailNotificationsEnabled();
        String preferencesBefore = user.getNotificationPreferences();

        if (request.emailNotificationsEnabled() != null) {
            boolean nextValue = request.emailNotificationsEnabled();
            if (user.isEmailNotificationsEnabled() != nextValue) {
                user.setEmailNotificationsEnabled(nextValue);
                changed = true;
            }
        }

        if (request.notificationPreferences() != null) {
            String normalizedPreferences = NotificationPreferenceUtils.serializePreferences(objectMapper, request.notificationPreferences());
            if (normalizedPreferences != null && !normalizedPreferences.equals(user.getNotificationPreferences())) {
                user.setNotificationPreferences(normalizedPreferences);
                changed = true;
            }
        }

        if (changed) {
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "UPDATE_NOTIFICATION_SETTINGS",
                    null,
                    null,
                    "Notification settings updated",
                    java.util.stream.Stream.of(
                            com.eqms.util.AuditChanges.of("E-mail Notifications", emailBefore ? "Yes" : "No", user.isEmailNotificationsEnabled() ? "Yes" : "No"),
                            com.eqms.util.AuditChanges.of("Notification Preferences", preferencesBefore, user.getNotificationPreferences()))
                            .filter(change -> !java.util.Objects.equals(change.oldValue(), change.newValue())).toList()
            );
        }

        return toAuthUserResponse(user, currentUserService.requireAuthenticatedPrincipal().sessionId());
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new IllegalArgumentException("Passwords do not match");
        }
        UserAccount user = currentUserService.requireCurrentUser();

        // The current password is asked only at the first sign-in of a new account (owner decision DEC-SEC-2026-12-03-02): not after a reset or an unlock by
        // the administrator, not for an expired password, not in Personal Information (DEC-SEC-2026-12-02-02); a value sent there is not used.
        // A wrong one is a 400, not a 401: a 401 would read as "the session ended".
        if (isFirstSignIn(user)) {
            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new IllegalArgumentException("Enter your current password");
            }
            if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new IllegalArgumentException("Current password is invalid");
            }
        }
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw new IllegalArgumentException("The new password must be different from the current password");
        }

        // Enforce password policy
        systemConfigurationService.validatePasswordPolicy(request.newPassword(), user);

        // Enforce password history
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        if (security != null && security.path("preventPasswordReuse").asBoolean(true)) {
            int historyCount = security.path("passwordHistoryCount").asInt(5);
            systemConfigurationService.validatePasswordHistory(request.newPassword(), user.getPasswordHistory(), historyCount, passwordEncoder);
        }

        String oldPasswordChangedAt = DateTimeFormatUtils.formatDateTime(user.getPasswordChangedAt());

        String newHash = passwordEncoder.encode(request.newPassword());
        user.setPasswordHash(newHash);

        // Update password history
        if (security != null) {
            int historyCount = security.path("passwordHistoryCount").asInt(5);
            user.setPasswordHistory(systemConfigurationService.updatePasswordHistory(user.getPasswordHistory(), newHash, historyCount));
        }

        user.setMustChangePassword(false);
        user.setPasswordChangedAt(Instant.now());
        revokeTrustedDevices(user, "Password changed");
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "CHANGE_PASSWORD",
                null,
                null,
                "Password changed successfully",
                List.of(new AuditTrailChangeResponse("Password Changed At", oldPasswordChangedAt, DateTimeFormatUtils.formatDateTime(user.getPasswordChangedAt())))
        );
        notificationDispatcher.dispatch("security.password_changed", List.of(user), Map.of());
    }

    @Transactional
    public void forgotPassword(ForgotPasswordRequest request, HttpServletRequest httpRequest) {
        String normalizedIdentifier = request.identifier() == null ? "" : request.identifier().trim();
        Optional<UserAccount> optionalUser = userRepository.findByEmail(normalizedIdentifier)
                .or(() -> userRepository.findByUsername(normalizedIdentifier));
        if (optionalUser.isEmpty()) {
            return;
        }
        UserAccount user = optionalUser.get();
        // A person does not reset their own password (owner, 2026-12-03, DEC-SEC-2026-12-03-06): the request goes to the people who reset passwords
        // (settings.user.reset_password); one of them resets it in User Management and the new sign-in details are e-mailed to the person.
        auditService.log(
                "password_reset_requested",
                user,
                auditDetails(
                        "identifier", normalizedIdentifier,
                        "reason", safeAuditText(request.reason()),
                        "handledBy", "administrator"
                ),
                clientIp(httpRequest),
                userAgent(httpRequest)
        );
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "REQUEST_PASSWORD_RESET",
                null,
                null,
                "Password reset requested from the administrator",
                List.of(
                        new AuditTrailChangeResponse("Identifier", null, normalizedIdentifier),
                        new AuditTrailChangeResponse("Reason", null, safeAuditText(request.reason()))
                )
        );

        String requestedAt = DateTimeFormatUtils.formatDateTime(Instant.now());
        Map<String, String> variables = new java.util.HashMap<>();
        variables.put("requesterName", user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName());
        variables.put("username", user.getUsername());
        variables.put("email", user.getEmail() == null ? "" : user.getEmail());
        variables.put("reason", safeAuditText(request.reason()) == null ? "" : safeAuditText(request.reason()));
        variables.put("requestedAt", requestedAt);
        variables.put("actionUrl", "/settings/users/profile/" + user.getId());
        // the people who reset passwords, except the person who asks: nobody resets their own password
        List<UserAccount> resetters = userRepository.findAllByStatus(UserStatus.Active).stream()
                .filter(candidate -> !candidate.getId().equals(user.getId()))
                .filter(candidate -> permissionEvaluationService.hasPermission(candidate, "settings.user.reset_password"))
                .toList();
        if (resetters.isEmpty()) {
            org.slf4j.LoggerFactory.getLogger(AuthService.class).warn("A password reset was requested but no other active user may reset passwords");
        }
        runAfterCommit(() -> notificationDispatcher.dispatchIndependently(PASSWORD_RESET_REQUESTED, resetters, variables));
    }

    @Transactional
    public SetupMfaResponse setupMfa(SetupMfaRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        String method = request != null && request.method() != null ? request.method().toLowerCase(Locale.ROOT) : "app";

        MfaFactor factor = mfaFactorRepository.findByUserIdAndMethod(user.getId(), toMfaMethod(method))
                .orElseGet(MfaFactor::new);
        factor.setUser(user);
        factor.setMethod(toMfaMethod(method));
        // a new setup: a new code, and the wrong codes are counted again from zero (DEC-SEC-2026-12-03-05)
        factor.setSetupStartedAt(Instant.now());
        factor.setSetupAttempts(0);

        if ("app".equals(method)) {
            String secret = totpService.generateSecret();
            factor.setSecretEncrypted(secret);
            factor.setEnabled(false);
            mfaFactorRepository.save(factor);
            auditService.log("mfa_setup_started", user, auditDetails("method", method), null, null);
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "MFA_SETUP",
                    null,
                    null,
                    "Authenticator app setup initialized"
            );
            return new SetupMfaResponse(secret, totpService.createOtpAuthUri("EQMS", user.getUsername(), secret), "app");
        }

        // The code proves the person reads the mailbox: only its hash is kept, and it is never sent back to the browser (DEC-SEC-2026-12-03-04).
        String activationCode = generateOtp();
        factor.setSecretEncrypted(passwordEncoder.encode(activationCode));
        factor.setEnabled(false);
        mfaFactorRepository.save(factor);

        String validMinutes = String.valueOf(mfaSetupCodeMinutes());
        runAfterCommit(() -> notificationDispatcher.dispatchIndependently(
                NotificationMandatoryEvents.MFA_LOGIN_CODE, List.of(user),
                Map.of("otpCode", activationCode, "expiresIn", validMinutes)));
        auditService.log("mfa_setup_started", user, auditDetails("method", method), null, null);
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "MFA_SETUP",
                null,
                null,
                "Email MFA setup initialized"
        );

        return new SetupMfaResponse(null, null, "email");
    }

    /** Security > Sessions & Accounts: how long the e-mail setup code is valid (DEC-SEC-2026-12-03-05). */
    private int mfaSetupCodeMinutes() {
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        return security == null ? 10 : Math.max(1, Math.min(60, security.path("mfaSetupCodeMinutes").asInt(10)));
    }

    // noRollbackFor: a wrong code is an expected outcome; the count of wrong codes (and of the account lockout) must persist although this method throws.
    @Transactional(noRollbackFor = IllegalArgumentException.class)
    public void enableMfa(EnableMfaRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        String method = request.method() == null ? "app" : request.method().toLowerCase(Locale.ROOT);
        // A wrong or missing code is a 400, not a 401: the screen would read a 401 as "the session ended" and sign the person out (DEC-SEC-2026-12-03-04).
        // Attempts are limited with the password change (RateLimitFilter).
        MfaFactor factor = mfaFactorRepository.findByUserIdAndMethod(user.getId(), toMfaMethod(method))
                .orElseThrow(() -> new IllegalArgumentException("Start the setup of multi-factor authentication again"));

        // Security > Sessions & Accounts (DEC-SEC-2026-12-03-05): the e-mail code is valid for a set time, a setup takes a set number of wrong codes,
        // and the wrong codes may count toward Account Lockout like wrong codes at sign-in.
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        int maxSetupAttempts = security == null ? 5 : Math.max(3, Math.min(10, security.path("mfaSetupMaxAttempts").asInt(5)));
        boolean countsTowardLockout = security == null || security.path("mfaSetupCountsTowardLockout").asBoolean(true);
        String again = "email".equals(method) ? "Press Resend Code to get a new code" : "Start the setup again";
        if (factor.getSetupAttempts() >= maxSetupAttempts) {
            throw new IllegalArgumentException("Too many wrong codes for this setup. " + again);
        }
        if ("email".equals(method) && (factor.getSetupStartedAt() == null
                || factor.getSetupStartedAt().plus(java.time.Duration.ofMinutes(mfaSetupCodeMinutes())).isBefore(Instant.now()))) {
            throw new IllegalArgumentException("The code has expired. " + again);
        }

        boolean valid;
        if ("app".equals(method)) {
            valid = totpService.verify(factor.getSecretEncrypted(), request.otp());
        } else {
            valid = factor.getSecretEncrypted() != null && request.otp() != null && passwordEncoder.matches(request.otp(), factor.getSecretEncrypted());
        }

        if (!valid) {
            factor.setSetupAttempts(factor.getSetupAttempts() + 1);
            auditService.log("mfa_setup_failed", user, auditDetails("method", method, "attempt", factor.getSetupAttempts()), null, null);
            String message = "Invalid verification code";
            if (countsTowardLockout) {
                message = registerFailedAttempt(user, null, "Verification code", () -> trailService.logAs(
                        user, "USER", user.getFullName(), user.getId(), "MFA_SETUP", null, null,
                        "Verification code is incorrect while turning on multi-factor authentication (" + method + ")"));
                if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now())) {
                    // a locked account keeps no session open
                    sessionRepository.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(user.getId()).forEach(session -> {
                        session.setRevokedAt(Instant.now());
                        session.setCurrentSession(false);
                        session.setStatus(AuthSession.SessionStatus.REVOKED);
                    });
                }
            } else if (factor.getSetupAttempts() >= maxSetupAttempts) {
                message = "Too many wrong codes for this setup. " + again;
            }
            throw new IllegalArgumentException(message);
        }

        factor.setSetupAttempts(0);
        factor.setSetupStartedAt(null);
        factor.setEnabled(true);
        user.setMfaEnabled(true);
        // Signing in asks the e-mail code when the e-mail method is on: without this the e-mail set up here was never asked for (DEC-SEC-2026-12-03-04)
        if ("email".equals(method)) {
            user.setMfaEmailFallbackEnabled(true);
        }
        revokeTrustedDevices(user, "MFA enabled");
        auditService.log("mfa_enabled", user, auditDetails("method", method), null, null);
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "ENABLE_MFA",
                null,
                null,
                "MFA enabled successfully"
        );
        notificationDispatcher.dispatch("security.mfa_updated", List.of(user), Map.of());
    }

    @Transactional
    public void disableMfa(DisableMfaRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();
        if (request.password() == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            // 400, not 401: a 401 would sign the person out of the screen they are on (DEC-SEC-2026-12-03-04)
            throw new IllegalArgumentException("Password verification failed");
        }
        mfaFactorRepository.findByUserIdAndMethod(user.getId(), MfaMethod.app)
                .ifPresent(factor -> factor.setEnabled(false));
        user.setMfaEnabled(false);
        revokeTrustedDevices(user, "MFA disabled");
        auditService.log("mfa_disabled", user, Map.of(), null, null);
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "DISABLE_MFA",
                null,
                null,
                "Authenticator app disabled"
        );
        notificationDispatcher.dispatch("security.mfa_updated", List.of(user), Map.of());
    }

    @Transactional
    public void updateMfaSettings(UpdateMfaSettingsRequest request) {
        UserAccount user = currentUserService.requireCurrentUser();

        if (request.mfaEmailFallbackEnabled() != null) {
            boolean previous = user.isMfaEmailFallbackEnabled();
            user.setMfaEmailFallbackEnabled(request.mfaEmailFallbackEnabled());
            if (previous != request.mfaEmailFallbackEnabled()) {
                revokeTrustedDevices(user, "MFA email fallback changed");
            }
            auditService.log(
                    "mfa_settings_updated",
                    user,
                    Map.of("emailFallbackEnabled", request.mfaEmailFallbackEnabled()),
                    null,
                    null
            );
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "UPDATE_MFA_SETTINGS",
                    null,
                    null,
                    "MFA email fallback " + (request.mfaEmailFallbackEnabled() ? "enabled" : "disabled"),
                    java.util.List.of(com.eqms.util.AuditChanges.of("MFA E-mail Fallback", previous ? "Yes" : "No", request.mfaEmailFallbackEnabled() ? "Yes" : "No"))
            );
        }
        if (request.mfaRememberDeviceEnabled() != null) {
            boolean previous = user.isMfaRememberDeviceEnabled();
            boolean enabled = request.mfaRememberDeviceEnabled();
            user.setMfaRememberDeviceEnabled(enabled);
            if (previous != enabled) {
                revokeTrustedDevices(user, enabled ? "Remember device enabled" : "Remember device disabled");
            }
            auditService.log(
                    "mfa_settings_updated",
                    user,
                    Map.of("rememberDeviceEnabled", enabled),
                    null,
                    null
            );
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName(),
                    user.getId(),
                    "UPDATE_MFA_SETTINGS",
                    null,
                    null,
                    "Remember this device " + (enabled ? "enabled" : "disabled"),
                    java.util.List.of(com.eqms.util.AuditChanges.of("Remember Device", previous ? "Yes" : "No", enabled ? "Yes" : "No"))
            );
        }
    }

    @Transactional
    public SendEmailOtpResponse sendEmailOtp(SendEmailOtpRequest request) {
        LoginChallenge challenge = challengeRepository.findByMfaTokenHash(tokenService.hashToken(request.mfaToken()))
                .orElseThrow(() -> new UnauthorizedException("MFA challenge not found or expired"));
        if (challenge.getConsumedAt() != null || challenge.isExpired()) {
            throw new UnauthorizedException("MFA challenge expired");
        }

        String rawOtp = generateOtp();
        challenge.setOtpHash(passwordEncoder.encode(rawOtp));
        challenge.setOtpExpiresAt(Instant.now().plusSeconds(loginChallengeTtlMinutes * 60));
        auditService.log("login_otp_resent", challenge.getUser(), auditDetails("method", "email"), null, null);

        runAfterCommit(() -> notificationDispatcher.dispatchIndependently(
                NotificationMandatoryEvents.MFA_LOGIN_CODE, List.of(challenge.getUser()),
                Map.of("otpCode", rawOtp, "expiresIn", String.valueOf(loginChallengeTtlMinutes))));

        return new SendEmailOtpResponse(loginChallengeTtlMinutes * 60, 60);
    }

    @Transactional(readOnly = true)
    public List<SessionResponse> getSessions() {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        // Only the sessions that can still be used, newest first, at most MAX_LISTED_SESSIONS. The screen is
        // "active sessions"; it was sent every session ever made (4,057 rows, 623 KB for one user). Ended
        // sessions stay in the table untouched: they are records, and their retention is a QA decision.
        Instant now = Instant.now();
        return sessionRepository.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(principal.userId())
                .stream()
                .filter(session -> session.getExpiresAt() == null || session.getExpiresAt().isAfter(now))
                .limit(MAX_LISTED_SESSIONS)
                .map(session -> new SessionResponse(
                        session.getId().toString(),
                        deviceOf(session),
                        session.getIpAddress(),
                        DateTimeFormatUtils.formatDateTime(session.getLastActivityAt()),
                        session.getId().equals(principal.sessionId())
                ))
                .toList();
    }

    /** The device of a session: its saved name, or one read from its User-Agent (the sessions made before the name was saved), else "Unknown Device". */
    private static String deviceOf(AuthSession session) {
        return com.eqms.util.DeviceDescriptions.forSession(session.getDeviceName(), session.getUserAgent());
    }

    @Transactional
    public void revokeSession(String sessionId) {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        UUID id;
        try {
            id = UUID.fromString(sessionId);
        } catch (IllegalArgumentException ex) {
            throw new EntityNotFoundException("Session not found");
        }
        AuthSession session = sessionRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Session not found"));
        if (!session.getUser().getId().equals(principal.userId())) {
            throw new UnauthorizedException("Session does not belong to current user");
        }
        String oldStatus = session.getRevokedAt() == null ? "ACTIVE" : "REVOKED";
        session.setRevokedAt(Instant.now());
        session.setCurrentSession(false);
        trailService.logAs(
                session.getUser(),
                "SESSION",
                "Authentication Session",
                session.getId(),
                "REVOKE_SESSION",
                oldStatus,
                "REVOKED",
                "Session revoked from profile"
        );
    }

    @Transactional
    public void revokeOtherSessions() {
        AuthenticatedUser principal = currentUserService.requireAuthenticatedPrincipal();
        sessionRepository.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(principal.userId())
                .forEach(session -> {
                    if (!session.getId().equals(principal.sessionId())) {
                        session.setRevokedAt(Instant.now());
                        session.setCurrentSession(false);
                        trailService.logAs(
                                session.getUser(),
                                "SESSION",
                                "Authentication Session",
                                session.getId(),
                                "REVOKE_SESSION",
                                "ACTIVE",
                                "REVOKED",
                                "Other session revoked from profile"
                        );
                    }
                });
    }

    // Authentication failures must not roll back the security audit event written below.
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public VerifySignatureResponse verifySignature(VerifySignatureRequest request) {
        return verifySignature(request, null);
    }

    /**
     * Checks the signer's username and password before a signature. A wrong password counts toward its own count and limit (Maximum Signature
     * Attempts), apart from the wrong passwords at sign-in. It is written to the Audit Trail, and when it is the entry that reaches the limit the
     * account is locked and the session it was made on ends too. A right password clears the signing count.
     */
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public VerifySignatureResponse verifySignature(VerifySignatureRequest request, HttpServletRequest httpRequest) {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        rejectLockedAccount(currentUser);
        String normalizedUsername = request.username() == null ? "" : request.username().trim();
        if (!StringUtils.hasText(normalizedUsername)) {
            auditService.log("esign_verify_failed", currentUser, auditDetails("reason", "signature_username_missing"), null, null);
            throw new UnauthorizedException("Username is required for electronic signature");
        }
        if (!currentUser.getUsername().equalsIgnoreCase(normalizedUsername)) {
            auditService.log("esign_verify_failed", currentUser, auditDetails("identifier", normalizedUsername, "reason", "signature_user_mismatch"), null, null);
            throw new UnauthorizedException("Electronic signature must belong to the current user");
        }
        if (!StringUtils.hasText(request.password()) || !passwordEncoder.matches(request.password(), currentUser.getPasswordHash())) {
            String message = registerFailedAttempt(currentUser, httpRequest, "Password", true, () ->
                    auditService.log("esign_verify_failed", currentUser, auditDetails("identifier", currentUser.getUsername(), "reason", "signature_password_incorrect"), clientIp(httpRequest), userAgent(httpRequest)));
            endSessionIfAccountLockedOut(currentUser, httpRequest);
            throw new UnauthorizedException(message);
        }
        if (currentUser.getFailedSignatureCount() > 0) {
            currentUser.setFailedSignatureCount(0); // a right password when signing clears the signing count only; the sign-in count is a separate one
        }
        String signatureToken = tokenService.createSignatureToken(currentUser);
        // Deliberately NOT a separate "VERIFY_E_SIGNATURE" Audit Trail row. This only checks the
        // user's username and password to issue a short-lived signatureToken -- it isn't itself a GxP action on
        // any record, and the resulting signed action (RECALL/APPROVE/...) already shows
        // electronicSignatureApplied=true on its own row. auditService.log() below still records
        // the security-relevant success/failure event in the separate security audit log.
        auditService.log("esign_verify_success", currentUser, Map.of(), null, null);
        return new VerifySignatureResponse(
                true,
                currentUser.getId().toString(),
                currentUser.getUsername(),
                currentUser.getFullName(),
                currentUser.getPosition(),
                currentUser.getDepartment(),
                DateTimeFormatUtils.formatDateTime(Instant.now()),
                signatureToken
        );
    }

    private String handleFailedLogin(UserAccount user, HttpServletRequest request) {
        return registerFailedAttempt(user, request, "Password", () -> {
            auditService.log("login_failed", user, auditDetails("username", user.getUsername()), clientIp(request), userAgent(request));
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName(),
                    user.getId(),
                    "LOGIN",
                    null,
                    "REVOKED",
                    "Password is incorrect"
            );
        });
    }

    /**
     * One wrong entry of a factor (the password or the verification code), at sign-in or when unlocking a session: it counts toward the account lockout of the Security
     * configuration (Enable Account Lockout, Maximum Login Attempts), and {@code attemptLog} writes the record of the attempt itself before the lockout is recorded.
     * Returns what the person is told.
     */
    private String registerFailedAttempt(UserAccount user, HttpServletRequest request, String factor, Runnable attemptLog) {
        return registerFailedAttempt(user, request, factor, false, attemptLog);
    }

    /**
     * {@code atSigning}: the wrong entry was made when signing. It is counted apart from the wrong entries at sign-in, against its own limit; the
     * on/off switch of Account Lockout is the same for both, and reaching either limit locks the account.
     */
    private String registerFailedAttempt(UserAccount user, HttpServletRequest request, String factor, boolean atSigning, Runnable attemptLog) {
        String kind = atSigning ? "signing attempts" : "login attempts";
        int count = (atSigning ? user.getFailedSignatureCount() : user.getFailedLoginCount()) + 1;
        if (atSigning) {
            user.setFailedSignatureCount(count);
        } else {
            user.setFailedLoginCount(count);
        }
        com.fasterxml.jackson.databind.JsonNode security = systemConfigurationService.requireConfiguration().getSecurityConfig();
        boolean lockoutEnabled = security != null && security.path("enableAccountLockout").asBoolean(true);
        int maxAttempts = security != null ? security.path(atSigning ? "maxSignatureAttempts" : "maxLoginAttempts").asInt(5) : 5;

        boolean justLockedOut = lockoutEnabled && count >= maxAttempts;
        if (justLockedOut) {
            user.setLockedUntil(Instant.now().plus(36500, java.time.temporal.ChronoUnit.DAYS));
            notificationDispatcher.dispatch("security.account_locked", List.of(user), Map.of());
        }
        attemptLog.run();
        // The above "LOGIN"/REVOKED entry is written for every wrong-password attempt and looks
        // identical whether or not this was the attempt that crossed the threshold -- an admin
        // reading the trail can't tell "just another wrong password" from "system auto-locked
        // the account here" without cross-referencing locked_until. Log a second, distinct entry
        // only on the exact attempt that trips the lockout so it's visible as its own row.
        if (justLockedOut) {
            auditService.log("account_locked", user, auditDetails(
                    "username", user.getUsername(),
                    "reason", atSigning ? "auto_lockout_max_signature_attempts" : "auto_lockout_max_attempts",
                    atSigning ? "failedSignatureCount" : "failedLoginCount", count
            ), clientIp(request), userAgent(request));
            trailService.logAs(
                    user,
                    "USER",
                    user.getFullName() == null || user.getFullName().isBlank() ? user.getUsername() : user.getFullName(),
                    user.getId(),
                    "ACCOUNT_LOCKED",
                    "ACTIVE",
                    "LOCKED",
                    "System automatically locked this account after " + count
                            + " consecutive failed " + kind + " (limit: " + maxAttempts + ")."
            );
        }
        if (lockoutEnabled) {
            int remaining = Math.max(0, maxAttempts - count);
            if (remaining == 0) {
                return atSigning
                        ? "Account is locked after too many failed signing attempts. Please contact an administrator."
                        : "Account is locked after too many failed login attempts. Please contact an administrator.";
            }
            return factor + " is incorrect. You have " + remaining
                    + (atSigning ? " signing attempt" : " login attempt") + (remaining == 1 ? "" : "s")
                    + " remaining before your account is locked.";
        }
        return factor + " is incorrect";
    }

    private void resetLoginFailures(UserAccount user) {
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
    }

    private LoginChallengeResponse createLoginChallenge(UserAccount user, List<String> availableMethods, HttpServletRequest request) {
        return createLoginChallenge(user, availableMethods, request, null);
    }

    /** {@code sessionId} binds the challenge to the locked session it unlocks; null for a sign-in. */
    private LoginChallengeResponse createLoginChallenge(UserAccount user, List<String> availableMethods, HttpServletRequest request, UUID sessionId) {
        String rawChallengeToken = tokenService.createRefreshToken();
        String rawOtp = generateOtp();

        LoginChallenge challenge = new LoginChallenge();
        challenge.setUser(user);
        challenge.setMfaTokenHash(tokenService.hashToken(rawChallengeToken));
        challenge.setAvailableMethods(availableMethods);
        challenge.setMaskedEmail(maskEmail(user.getEmail()));
        challenge.setOtpHash(passwordEncoder.encode(rawOtp));
        challenge.setOtpExpiresAt(Instant.now().plusSeconds(loginChallengeTtlMinutes * 60));
        challenge.setSessionId(sessionId);
        challengeRepository.save(challenge);

        auditService.log(sessionId == null ? "login_challenge_created" : "session_reauth_challenge_created", user, auditDetails(
                "methods", challenge.getAvailableMethods()
        ), clientIp(request), userAgent(request));

        return new LoginChallengeResponse(
                true,
                rawChallengeToken,
                challenge.getAvailableMethods(),
                challenge.getMaskedEmail(),
                user.getUsername(),
                loginChallengeTtlMinutes * 60,
                sessionId == null && user.isMfaRememberDeviceEnabled() // a trusted device never skips the code that unlocks a session
        );
    }

    private AuthSession createSession(UserAccount user, HttpServletRequest request, String deviceName) {
        String rawRefreshToken = tokenService.createRefreshToken();
        AuthSession session = new AuthSession();
        session.setUser(user);
        session.setRefreshTokenHash(tokenService.hashToken(rawRefreshToken));
        session.setDeviceName(deviceName != null ? deviceName : com.eqms.util.DeviceDescriptions.fromRequest(request));
        session.setIpAddress(clientIp(request));
        session.setUserAgent(userAgent(request));
        session.setExpiresAt(Instant.now().plusSeconds(refreshTokenTtlDays * 24 * 60 * 60));
        authSessionInit(session);
        sessionRepository.save(session);
        // Newest sign-in wins: when the account is over its limit of sessions, the oldest ones end now (no-op when the limit is 0).
        if (concurrentSessions != null) {
            concurrentSessions.enforceLimit(user, session, clientIp(request), userAgent(request));
        }
        return session;
    }

    /** Optional so that the unit tests that build this service by hand keep working; Spring always provides it. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setConcurrentSessions(ConcurrentSessionService concurrentSessions) {
        this.concurrentSessions = concurrentSessions;
    }

    /** Optional for the same reason; Spring always provides it. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setEmailVerification(EmailVerificationService emailVerification) {
        this.emailVerification = emailVerification;
    }

    /**
     * The first sign-in of a new account: the person must replace the temporary password and has never changed it. A reset or an unlock by the administrator
     * records when the password was set, and an expired password has been changed before, so neither is a first sign-in.
     */
    static boolean isFirstSignIn(UserAccount user) {
        return user != null && user.isMustChangePassword() && user.getPasswordChangedAt() == null;
    }

    /** Why the person must change the password now (the wording of the change screen), or null when nothing is required. */
    private String passwordChangeReason(UserAccount user) {
        if (isFirstSignIn(user)) return "FIRST_LOGIN";
        if (user.isMustChangePassword()) return "ADMIN_RESET";
        return systemConfigurationService.isPasswordExpired(user) ? "PASSWORD_EXPIRED" : null;
    }

    /** Personal Information: send the verification e-mail of the person's address again. */
    @Transactional
    public void resendEmailVerification() {
        requireEmailVerification().resend(currentUserService.requireCurrentUser());
    }

    /** The button of the verification e-mail (no session). */
    @Transactional
    public String verifyEmail(String token) {
        return requireEmailVerification().verify(token);
    }

    private EmailVerificationService requireEmailVerification() {
        if (emailVerification == null) throw new IllegalStateException("E-mail verification is not available");
        return emailVerification;
    }

    /** What the screens of the person's own account need: the reason of a required password change, whether the current password is asked, and the e-mail verification. */
    @Transactional(readOnly = true)
    public Map<String, Object> accountStatus() {
        UserAccount user = currentUserService.requireCurrentUser();
        Map<String, Object> status = new java.util.LinkedHashMap<>();
        status.put("passwordChangeReason", passwordChangeReason(user));
        status.put("currentPasswordRequired", isFirstSignIn(user));
        EmailVerificationService.Status email = emailVerification == null ? null : emailVerification.status(user);
        status.put("emailVerified", email != null && email.verified());
        status.put("emailVerifiedAt", email == null ? null : email.verifiedAt());
        status.put("emailVerificationSentAt", email == null ? null : email.lastSentAt());
        return status;
    }

    private void authSessionInit(AuthSession session) {
        session.setCurrentSession(true);
        session.setLastActivityAt(Instant.now());
        session.setCreatedAt(Instant.now());
    }

    private AuthResponse buildAuthResponse(UserAccount user, AuthSession session) {
        String rawAccessToken = tokenService.createAccessToken(user, session.getId());
        String rawRefreshToken = tokenService.createRefreshToken();
        session.setRefreshTokenHash(tokenService.hashToken(rawRefreshToken));
        session.setExpiresAt(Instant.now().plusSeconds(refreshTokenTtlDays * 24 * 60 * 60));
        return new AuthResponse(
                toAuthUserResponse(user, session.getId()),
                rawAccessToken,
                rawRefreshToken,
                accessTokenTtlMinutes * 60
        );
    }

    private AuthUserResponse toAuthUserResponse(UserAccount user, UUID sessionId) {
        List<String> permissions = permissionCodesForRole(user).stream()
                .sorted(String::compareToIgnoreCase)
                .toList();
        boolean requirePasswordChange = requiresPasswordChange(user);
        boolean mfaSetupRequired = requiresMfaSetup(user);
        return new AuthUserResponse(
                user.getId().toString(),
                user.getUsername(),
                user.getFullName(),
                user.getEmail(),
                user.getRoleName(),
                user.getDepartment(),
                user.getAvatar(),
                requirePasswordChange,
                user.isMfaEnabled(),
                user.isMfaEmailFallbackEnabled(),
                user.isMfaRememberDeviceEnabled(),
                user.isEmailNotificationsEnabled(),
                NotificationPreferenceUtils.parsePreferences(objectMapper, user.getNotificationPreferences()),
                mfaSetupRequired,
                systemConfigurationService.isMaintenanceModeEnabled(),
                permissions,
                user.getEmployeeCode(),
                user.getPosition(),
                user.getBusinessUnit(),
                user.getEmploymentType(),
                user.getStartDate() != null ? user.getStartDate().toString() : null,
                user.getNationality(),
                user.getDateOfBirth() != null ? user.getDateOfBirth().toString() : null,
                user.getGender(),
                user.getAddress(),
                user.getManagerName(),
                user.getLanguage(),
                user.getIdNumber(),
                user.getProfessionalLevel(),
                user.getAreaOfExpertise(),
                user.getYearsOfExperience(),
                user.getPreviousEmployer(),
                user.getStatus() != null ? user.getStatus().name() : null,
                user.getLastLoginAt() != null ? DateTimeFormatUtils.formatDateTime(user.getLastLoginAt()) : null,
                DateTimeFormatUtils.formatDateTime(user.getCreatedAt()),
                DateTimeFormatUtils.formatDateTime(user.getUpdatedAt()),
                DateTimeFormatUtils.formatDateTime(user.getPasswordChangedAt()),
                user.getSuspendReason(),
                user.getSuspendedUntil() != null ? user.getSuspendedUntil().toString() : null,
                user.getTerminationReason(),
                user.getTerminationDate() != null ? user.getTerminationDate().toString() : null,
                user.isMfaRequiredByAdmin()
        );
    }

    private UserProfileResponse toUserProfileResponse(UserAccount user, UUID sessionId) {
        List<String> permissions = permissionCodesForRole(user).stream()
                .sorted(String::compareToIgnoreCase)
                .toList();
        boolean requirePasswordChange = requiresPasswordChange(user);
        boolean mfaSetupRequired = requiresMfaSetup(user);
        return new UserProfileResponse(
                user.getId().toString(),
                user.getUsername(),
                user.getFullName(),
                user.getEmail(),
                user.getRoleName(),
                user.getDepartment(),
                user.getPhone(),
                user.getAvatar(),
                requirePasswordChange,
                user.isMfaEnabled(),
                user.isMfaEmailFallbackEnabled(),
                user.isMfaRememberDeviceEnabled(),
                user.isEmailNotificationsEnabled(),
                NotificationPreferenceUtils.parsePreferences(objectMapper, user.getNotificationPreferences()),
                mfaSetupRequired,
                systemConfigurationService.isMaintenanceModeEnabled(),
                permissions,
                user.getEmployeeCode(),
                user.getPosition(),
                user.getBusinessUnit(),
                user.getEmploymentType(),
                user.getStartDate() != null ? user.getStartDate().toString() : null,
                user.getNationality(),
                user.getDateOfBirth() != null ? user.getDateOfBirth().toString() : null,
                user.getGender(),
                user.getAddress(),
                user.getManagerName(),
                user.getLanguage(),
                user.getIdNumber(),
                user.getProfessionalLevel(),
                user.getAreaOfExpertise(),
                user.getYearsOfExperience(),
                user.getPreviousEmployer(),
                user.getStatus() != null ? user.getStatus().name() : null,
                user.getLastLoginAt() != null ? DateTimeFormatUtils.formatDateTime(user.getLastLoginAt()) : null,
                DateTimeFormatUtils.formatDateTime(user.getCreatedAt()),
                DateTimeFormatUtils.formatDateTime(user.getUpdatedAt()),
                DateTimeFormatUtils.formatDateTime(user.getPasswordChangedAt()),
                user.getSuspendReason(),
                user.getSuspendedUntil() != null ? user.getSuspendedUntil().toString() : null,
                user.getTerminationReason(),
                user.getTerminationDate() != null ? user.getTerminationDate().toString() : null
        );
    }

    private boolean requiresPasswordChange(UserAccount user) {
        return user != null && (user.isMustChangePassword() || systemConfigurationService.isPasswordExpired(user));
    }

    private boolean requiresMfaSetup(UserAccount user) {
        // Effective requirement = global "Enforce Two-Factor Authentication" OR this user's own
        // admin-mandated requirement. Per-user only ever ADDS a requirement, never exempts a user
        // from the global one. Setup is only "required" while the user has not yet enrolled any
        // factor (mfaEnabled) -- MFA setup should not be forced just because email fallback is
        // disabled; users may choose app, email, both, or neither once already enrolled.
        boolean requiredEffective = systemConfigurationService.isMfaRequiredGlobally() || user.isMfaRequiredByAdmin();
        return requiredEffective && !user.isMfaEnabled();
    }

    private Set<String> permissionCodesForRole(UserAccount user) {
        return permissionEvaluationService.getPermissionCodes(user);
    }

    private boolean equalsIgnoringNull(String left, String right) {
        return java.util.Objects.equals(
                left == null ? null : left.trim(),
                right == null ? null : right.trim()
        );
    }

    static final int MAX_LISTED_SESSIONS = 100;

    /**
     * A failed sign-in with a name that no account has is recorded like any failed sign-in (AUDIT_TRAIL_STANDARD 1.1: every login failure).
     * Before, only a wrong password of a real account left a trace, so a person trying names left none. The name is kept, cut to 80
     * characters, with the address; the failed-login count of the monitoring screen includes it. A failure to write never changes the answer.
     */
    private void recordUnknownAccountAttempt(String identifier, HttpServletRequest httpRequest) {
        try {
            String attempted = identifier == null ? "" : identifier.trim();
            if (attempted.length() > 80) attempted = attempted.substring(0, 80);
            auditService.log("login_failed", (UserAccount) null, auditDetails("username", attempted, "accountFound", false), clientIp(httpRequest), userAgent(httpRequest));
        } catch (RuntimeException failure) {
            org.slf4j.LoggerFactory.getLogger(AuthService.class).error("The failed sign-in of an unknown name could not be recorded: {}", failure.getMessage());
        }
    }

    private volatile String timingHash;

    /** A password hash of the same cost as the real ones, made once, for the sign-in of a name that does not exist. */
    private String timingEqualisationHash() {
        String hash = timingHash;
        if (hash == null) {
            hash = passwordEncoder.encode("timing-equalisation-not-a-password");
            timingHash = hash;
        }
        return hash;
    }

    private Optional<UserAccount> findActiveUserByIdentifier(String value) {
        if (value == null) {
            return Optional.empty();
        }

        String normalized = value.trim();
        if (normalized.isEmpty()) {
            return Optional.empty();
        }

        return userRepository.findByUsername(normalized)
                .or(() -> userRepository.findByEmail(normalized))
                .filter(user -> user.getStatus() == UserStatus.Active);
    }

    private boolean hasValidTrustedDevice(UserAccount user, HttpServletRequest request) {
        String rawToken = readCookie(request, TRUSTED_DEVICE_COOKIE);
        if (rawToken == null || rawToken.isBlank()) {
            return false;
        }
        Optional<MfaTrustedDevice> trustedDevice = mfaTrustedDeviceRepository.findByTokenHash(tokenService.hashToken(rawToken))
                .filter(device -> device.getUser().getId().equals(user.getId()));
        if (trustedDevice.isEmpty() || !trustedDevice.get().isValid()) {
            return false;
        }
        trustedDevice.get().setLastUsedAt(Instant.now());
        return true;
    }

    private String registerTrustedDevice(UserAccount user, HttpServletRequest request) {
        String rawToken = tokenService.createRefreshToken();
        MfaTrustedDevice trustedDevice = new MfaTrustedDevice();
        trustedDevice.setUser(user);
        trustedDevice.setTokenHash(tokenService.hashToken(rawToken));
        trustedDevice.setDeviceName(resolveDeviceName(request));
        trustedDevice.setIpAddress(clientIp(request));
        trustedDevice.setUserAgent(userAgent(request));
        trustedDevice.setExpiresAt(Instant.now().plusSeconds(TRUSTED_DEVICE_TTL_SECONDS));
        trustedDevice.setLastUsedAt(Instant.now());
        mfaTrustedDeviceRepository.save(trustedDevice);
        return rawToken;
    }

    private void revokeTrustedDevices(UserAccount user, String reason) {
        Instant now = Instant.now();
        mfaTrustedDeviceRepository.findAllByUser_Id(user.getId()).forEach(device -> {
            if (device.getRevokedAt() == null) {
                device.setRevokedAt(now);
            }
        });
        auditService.log("trusted_devices_revoked", user, auditDetails("reason", reason), null, null);
        trailService.logAs(
                user,
                "USER",
                user.getFullName(),
                user.getId(),
                "REVOKE_TRUSTED_DEVICES",
                null,
                null,
                reason
        );
    }

    private String readCookie(HttpServletRequest request, String name) {
        if (request.getCookies() == null) {
            return null;
        }
        for (jakarta.servlet.http.Cookie cookie : request.getCookies()) {
            if (name.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private String resolveDeviceName(HttpServletRequest request) {
        String device = com.eqms.util.DeviceDescriptions.fromRequest(request);
        return device == null ? "Unknown Device" : device;
    }

    private String generateOtp() {
        return String.format("%06d", RANDOM.nextInt(1_000_000));
    }

    private String maskEmail(String email) {
        if (email == null || !email.contains("@")) {
            return email;
        }
        String[] parts = email.split("@", 2);
        String name = parts[0];
        String domain = parts[1];
        if (name.length() <= 2) {
            return name.charAt(0) + "***@" + domain;
        }
        return name.charAt(0) + "***" + name.charAt(name.length() - 1) + "@" + domain;
    }

    private String safeAuditText(String value) {
        if (value == null) {
            return null;
        }
        String normalized = value.trim();
        return normalized.isEmpty() ? null : normalized;
    }

    private Map<String, Object> auditDetails(Object... keyValues) {
        Map<String, Object> details = new LinkedHashMap<>();
        for (int i = 0; i + 1 < keyValues.length; i += 2) {
            Object key = keyValues[i];
            Object value = keyValues[i + 1];
            if (key != null && value != null) {
                details.put(String.valueOf(key), value);
            }
        }
        return details;
    }

    /**
     * Defers a Runnable (an SMTP send, in every current caller) until the current @Transactional
     * method's transaction actually commits, instead of running it inline while the transaction
     * -- and the Hikari connection backing it -- is still open. A synchronous SMTP call inside an
     * open transaction was holding a DB connection idle for the full duration of the mail send;
     * at 500-concurrent-user scale that's real pressure on a pool sized for actual query work.
     * Falls back to running immediately when there is no active transaction (e.g. a unit test
     * calling the service method directly) so behavior outside a real transaction is unchanged.
     */
    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private Map<String, String> buildCommonEmailVariables(UserAccount user, Map<String, String> variables) {
        Map<String, String> merged = new LinkedHashMap<>();
        String fullName = user != null && user.getFullName() != null ? user.getFullName() : "";
        String email = user != null && user.getEmail() != null ? user.getEmail() : "";
        String currentDateTime = DateTimeFormatUtils.formatDateTime(Instant.now());
        String currentDate = currentDateTime != null && currentDateTime.contains(" ") ? currentDateTime.split(" ", 2)[0] : currentDateTime;
        String currentTime = currentDateTime != null && currentDateTime.contains(" ") ? currentDateTime.split(" ", 2)[1] : currentDateTime;
        merged.put("userName", fullName);
        merged.put("fullName", fullName);
        merged.put("displayName", fullName);
        merged.put("userEmail", email);
        merged.put("username", user != null && user.getUsername() != null ? user.getUsername() : "");
        merged.put("employeeCode", user != null && user.getEmployeeCode() != null ? user.getEmployeeCode() : "");
        merged.put("userRole", user != null && user.getRoleName() != null ? user.getRoleName() : "");
        merged.put("userDepartment", user != null && user.getDepartment() != null ? user.getDepartment() : "");
        merged.put("userPosition", user != null && user.getPosition() != null ? user.getPosition() : "");
        merged.put("businessUnit", user != null && user.getBusinessUnit() != null ? user.getBusinessUnit() : "");
        merged.put("systemName", "EQMS");
        merged.put("companyName", "EQMS");
        merged.put("currentDate", currentDate != null ? currentDate : "");
        merged.put("currentTime", currentTime != null ? currentTime : "");
        merged.put("currentDateTime", currentDateTime != null ? currentDateTime : "");
        if (variables != null) {
            variables.forEach((key, value) -> {
                if (key != null && !key.isBlank()) {
                    merged.put(key, value);
                }
            });
        }
        return merged;
    }

    private String clientIp(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    private String userAgent(HttpServletRequest request) {
        return request == null ? null : request.getHeader("User-Agent");
    }

    private MfaMethod toMfaMethod(String method) {
        return "email".equals(method) ? MfaMethod.email : MfaMethod.app;
    }
}
