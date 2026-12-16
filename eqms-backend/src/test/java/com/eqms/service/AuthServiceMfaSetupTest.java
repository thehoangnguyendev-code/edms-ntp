package com.eqms.service;

import com.eqms.auth.CurrentUserService;
import com.eqms.auth.TotpService;
import com.eqms.dto.auth.DisableMfaRequest;
import com.eqms.dto.auth.EnableMfaRequest;
import com.eqms.dto.auth.UpdateMfaSettingsRequest;
import com.eqms.dto.auth.SetupMfaRequest;
import com.eqms.dto.auth.SetupMfaResponse;
import com.eqms.entity.MfaFactor;
import com.eqms.entity.MfaMethod;
import com.eqms.entity.UserAccount;
import com.eqms.repository.MfaFactorRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Turning multi-factor authentication on and off (DEC-SEC-2026-12-03-04, -05). */
class AuthServiceMfaSetupTest {

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private final CurrentUserService currentUserService = Mockito.mock(CurrentUserService.class);
    private final MfaFactorRepository factors = Mockito.mock(MfaFactorRepository.class);
    private final TotpService totp = Mockito.mock(TotpService.class);
    private final SystemConfigurationService configuration = Mockito.mock(SystemConfigurationService.class);
    private final com.eqms.repository.AuthSessionRepository sessions = Mockito.mock(com.eqms.repository.AuthSessionRepository.class);
    private final com.fasterxml.jackson.databind.node.ObjectNode security = new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode()
            .put("mfaSetupCodeMinutes", 10).put("mfaSetupMaxAttempts", 3).put("mfaSetupCountsTowardLockout", false)
            .put("enableAccountLockout", true).put("maxLoginAttempts", 3);
    private final AuthService service = build();
    private final UserAccount user = person();

    private AuthService build() {
        try {
            var constructor = AuthService.class.getConstructors()[0];
            Object[] args = new Object[constructor.getParameterCount()];
            Class<?>[] types = constructor.getParameterTypes();
            for (int i = 0; i < args.length; i++) {
                if (types[i] == long.class) args[i] = 10L;
                else if (types[i] == int.class) args[i] = 0;
                else if (types[i] == boolean.class) args[i] = false;
                else if (types[i] == PasswordEncoder.class) args[i] = passwordEncoder;
                else if (types[i] == CurrentUserService.class) args[i] = currentUserService;
                else if (types[i] == MfaFactorRepository.class) args[i] = factors;
                else if (types[i] == TotpService.class) args[i] = totp;
                else if (types[i] == SystemConfigurationService.class) args[i] = configuration;
                else if (types[i] == com.eqms.repository.AuthSessionRepository.class) args[i] = sessions;
                else args[i] = Mockito.mock(types[i]);
            }
            return (AuthService) constructor.newInstance(args);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private UserAccount person() {
        UserAccount account = new UserAccount();
        account.setId(UUID.randomUUID());
        account.setUsername("dco.test1");
        account.setFullName("DCO Test 1");
        account.setPasswordHash(passwordEncoder.encode("Current@123"));
        when(currentUserService.requireCurrentUser()).thenReturn(account);
        com.eqms.entity.SystemConfiguration config = new com.eqms.entity.SystemConfiguration();
        config.setSecurityConfig(security);
        when(configuration.requireConfiguration()).thenReturn(config);
        return account;
    }

    @Test
    void theEmailCodeIsKeptHashedAndNeverSentBackToTheBrowser() {
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.email)).thenReturn(Optional.empty());
        SetupMfaResponse response = service.setupMfa(new SetupMfaRequest("email"));

        assertNull(response.secret());
        assertNull(response.qrCodeUrl());
        ArgumentCaptor<MfaFactor> saved = ArgumentCaptor.forClass(MfaFactor.class);
        verify(factors).save(saved.capture());
        assertTrue(saved.getValue().getSecretEncrypted().startsWith("$2"), "only the hash of the code is kept");
        assertFalse(saved.getValue().isEnabled());
    }

    @Test
    void aWrongEmailCodeIsA400AndTheRightOneMakesSignInAskForTheEmailCode() {
        MfaFactor factor = new MfaFactor();
        factor.setUser(user);
        factor.setMethod(MfaMethod.email);
        factor.setSecretEncrypted(passwordEncoder.encode("123456"));
        factor.setSetupStartedAt(java.time.Instant.now());
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.email)).thenReturn(Optional.of(factor));

        IllegalArgumentException wrong = assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("654321", "email")));
        assertEquals("Invalid verification code", wrong.getMessage());
        assertFalse(user.isMfaEnabled());

        service.enableMfa(new EnableMfaRequest("123456", "email"));
        assertTrue(factor.isEnabled());
        assertTrue(user.isMfaEnabled());
        assertTrue(user.isMfaEmailFallbackEnabled(), "signing in asks the e-mail code");
    }

    @Test
    void aWrongAppCodeOrAMissingSetupIsA400() {
        MfaFactor factor = new MfaFactor();
        factor.setMethod(MfaMethod.app);
        factor.setSecretEncrypted("SECRET");
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.app)).thenReturn(Optional.of(factor));
        when(totp.verify(eq("SECRET"), anyString())).thenReturn(false);
        assertEquals("Invalid verification code",
                assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "app"))).getMessage());

        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.app)).thenReturn(Optional.empty());
        assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "app")));
        assertFalse(user.isMfaEnabled());
    }

    private MfaFactor emailSetup(java.time.Instant started) {
        MfaFactor factor = new MfaFactor();
        factor.setUser(user);
        factor.setMethod(MfaMethod.email);
        factor.setSecretEncrypted(passwordEncoder.encode("123456"));
        factor.setSetupStartedAt(started);
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.email)).thenReturn(Optional.of(factor));
        return factor;
    }

    @Test
    void theEmailSetupCodeWorksForTheMinutesSetInSecurity() {
        emailSetup(java.time.Instant.now().minus(java.time.Duration.ofMinutes(11)));
        assertEquals("The code has expired. Press Resend Code to get a new code",
                assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("123456", "email"))).getMessage());
        assertFalse(user.isMfaEnabled());

        security.put("mfaSetupCodeMinutes", 15);
        service.enableMfa(new EnableMfaRequest("123456", "email"));
        assertTrue(user.isMfaEnabled());
    }

    @Test
    void aSetupStopsAfterTheWrongCodesSetInSecurityEvenWithTheRightCode() {
        MfaFactor factor = emailSetup(java.time.Instant.now());
        for (int i = 1; i <= 3; i++) {
            assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "email")));
        }
        assertEquals(3, factor.getSetupAttempts());
        assertEquals(0, user.getFailedLoginCount(), "not counted toward the lockout while the setting is off");
        assertEquals("Too many wrong codes for this setup. Press Resend Code to get a new code",
                assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("123456", "email"))).getMessage());
        assertFalse(user.isMfaEnabled());

        // a new code (Resend Code) counts from zero again
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.email)).thenReturn(Optional.of(factor));
        service.setupMfa(new SetupMfaRequest("email"));
        assertEquals(0, factor.getSetupAttempts());
    }

    @Test
    void wrongSetupCodesCountTowardTheLockoutWhenSetAndTheLockEndsTheSessions() {
        security.put("mfaSetupCountsTowardLockout", true).put("mfaSetupMaxAttempts", 10);
        emailSetup(java.time.Instant.now());
        com.eqms.entity.AuthSession open = new com.eqms.entity.AuthSession();
        open.setId(UUID.randomUUID());
        when(sessions.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(user.getId())).thenReturn(java.util.List.of(open));

        IllegalArgumentException first = assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "email")));
        assertTrue(first.getMessage().contains("2 login attempts remaining"), first.getMessage());
        assertEquals(1, user.getFailedLoginCount());
        assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "email")));
        IllegalArgumentException locked = assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "email")));
        assertTrue(locked.getMessage().startsWith("Account is locked"), locked.getMessage());
        assertTrue(user.getLockedUntil() != null && user.getLockedUntil().isAfter(java.time.Instant.now()));
        assertTrue(open.getRevokedAt() != null, "the open session ends with the lock");
    }

    @Test
    void wrongCodeCommitsAttemptsButSettingsFailureRollsBackTheCombinedTransaction() {
        var manager = Mockito.mock(PlatformTransactionManager.class);
        var incorrectCode = new SimpleTransactionStatus();
        var failedSave = new SimpleTransactionStatus();
        when(manager.getTransaction(any())).thenReturn(incorrectCode, failedSave);
        var interceptor = new TransactionInterceptor();
        interceptor.setTransactionManager(manager);
        interceptor.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
        var factory = new ProxyFactory(service);
        factory.addAdvice(interceptor);
        var transactional = (AuthService) factory.getProxy();
        MfaFactor factor = new MfaFactor();
        factor.setMethod(MfaMethod.app);
        factor.setSecretEncrypted("SECRET");
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.app)).thenReturn(Optional.of(factor));
        when(totp.verify("SECRET", "123456")).thenReturn(true);
        var settings = new UpdateMfaSettingsRequest(null, false);
        assertThrows(IllegalArgumentException.class, () -> transactional.enableMfa(new EnableMfaRequest("000000", "app", settings)));
        verify(manager).commit(incorrectCode);
        when(currentUserService.requireCurrentUser()).thenReturn(user).thenThrow(new IllegalArgumentException("settings failed"));
        var failure = assertThrows(IllegalArgumentException.class, () -> transactional.enableMfa(new EnableMfaRequest("123456", "app", settings)));
        assertEquals("settings failed", failure.getMessage());
        verify(manager).rollback(failedSave);
    }

    @Test
    void combinedDisableVerifiesPasswordBeforeApplyingEitherPreference() {
        user.setMfaEnabled(true);
        user.setMfaEmailFallbackEnabled(true);
        user.setMfaRememberDeviceEnabled(true);
        var settings = new UpdateMfaSettingsRequest(false, false);
        assertThrows(IllegalArgumentException.class, () -> service.disableMfa(new DisableMfaRequest("wrong", settings)));
        assertTrue(user.isMfaEnabled());
        assertTrue(user.isMfaEmailFallbackEnabled());
        assertTrue(user.isMfaRememberDeviceEnabled());
        service.disableMfa(new DisableMfaRequest("Current@123", settings));
        assertFalse(user.isMfaEnabled());
        assertFalse(user.isMfaEmailFallbackEnabled());
        assertFalse(user.isMfaRememberDeviceEnabled());
    }

    @Test
    void combinedEnableCountsInvalidCodesAndAppliesPreferencesOnlyOnSuccess() {
        user.setMfaRememberDeviceEnabled(true);
        user.setMfaEmailFallbackEnabled(true);
        MfaFactor factor = new MfaFactor();
        factor.setMethod(MfaMethod.app);
        factor.setSecretEncrypted("SECRET");
        when(factors.findByUserIdAndMethod(user.getId(), MfaMethod.app)).thenReturn(Optional.of(factor));
        when(totp.verify("SECRET", "123456")).thenReturn(true);
        var settings = new UpdateMfaSettingsRequest(null, false);
        assertThrows(IllegalArgumentException.class, () -> service.enableMfa(new EnableMfaRequest("000000", "app", settings)));
        assertEquals(1, factor.getSetupAttempts());
        assertTrue(user.isMfaRememberDeviceEnabled());
        assertFalse(user.isMfaEnabled());
        service.enableMfa(new EnableMfaRequest("123456", "app", settings));
        assertTrue(user.isMfaEnabled());
        assertTrue(user.isMfaEmailFallbackEnabled());
        assertFalse(user.isMfaRememberDeviceEnabled());
    }

    @Test
    void aWrongPasswordWhenTurningMfaOffIsA400AndChangesNothing() {
        user.setMfaEnabled(true);
        assertEquals("Password verification failed",
                assertThrows(IllegalArgumentException.class, () -> service.disableMfa(new DisableMfaRequest("Wrong@123"))).getMessage());
        assertTrue(user.isMfaEnabled());

        when(factors.findByUserIdAndMethod(any(), any())).thenReturn(Optional.empty());
        service.disableMfa(new DisableMfaRequest("Current@123"));
        assertFalse(user.isMfaEnabled());
    }
}
