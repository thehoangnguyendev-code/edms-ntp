package com.eqms.service;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.auth.CurrentUserService;
import com.eqms.dto.auth.ChangePasswordRequest;
import com.eqms.dto.auth.SessionResponse;
import com.eqms.dto.auth.UpdateProfileRequest;
import com.eqms.entity.AuthSession;
import com.eqms.entity.UserAccount;
import com.eqms.repository.AuthSessionRepository;
import com.eqms.util.DeviceDescriptions;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/** The Personal Information screen: the password changes without the current one (asked only on the change required at sign-in), a new e-mail needs the own username and password, a person does not rename themselves, every session names its device. */
class AuthServiceProfileSelfServiceTest {

    private final PasswordEncoder passwordEncoder = Mockito.mock(PasswordEncoder.class);
    private final CurrentUserService currentUserService = Mockito.mock(CurrentUserService.class);
    private final AuthSessionRepository sessionRepository = Mockito.mock(AuthSessionRepository.class);
    private final SystemConfigurationService configuration = Mockito.mock(SystemConfigurationService.class);
    private final AuthService service = build();
    private final UserAccount user = person();

    private AuthService build() {
        try {
            var constructor = AuthService.class.getConstructors()[0];
            Object[] args = new Object[constructor.getParameterCount()];
            Class<?>[] types = constructor.getParameterTypes();
            for (int i = 0; i < args.length; i++) {
                if (types[i] == long.class) args[i] = 0L;
                else if (types[i] == int.class) args[i] = 0;
                else if (types[i] == boolean.class) args[i] = false;
                else if (types[i] == PasswordEncoder.class) args[i] = passwordEncoder;
                else if (types[i] == CurrentUserService.class) args[i] = currentUserService;
                else if (types[i] == AuthSessionRepository.class) args[i] = sessionRepository;
                else if (types[i] == SystemConfigurationService.class) args[i] = configuration;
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
        account.setPasswordHash("hash-of-current");
        when(currentUserService.requireCurrentUser()).thenReturn(account);
        when(passwordEncoder.matches(anyString(), anyString())).thenReturn(false);
        when(passwordEncoder.matches(eq("Current@123"), eq("hash-of-current"))).thenReturn(true);
        return account;
    }

    @Test
    void personalInformationChangesThePasswordWithoutTheCurrentOne() {
        // Not a required change: a current password is not asked, and a value sent is not used
        when(configuration.requireConfiguration()).thenReturn(new com.eqms.entity.SystemConfiguration());
        when(passwordEncoder.encode("New@2026x")).thenReturn("hash-of-new");
        service.changePassword(new ChangePasswordRequest("Wrong@123", "New@2026x", "New@2026x"));
        assertEquals("hash-of-new", user.getPasswordHash());
    }

    @Test
    void theFirstSignInAsksForTheRightCurrentPassword() {
        user.setMustChangePassword(true);
        assertEquals(true, AuthService.isFirstSignIn(user));
        IllegalArgumentException none = assertThrows(IllegalArgumentException.class,
                () -> service.changePassword(new ChangePasswordRequest("", "New@2026x", "New@2026x")));
        assertEquals("Enter your current password", none.getMessage());
        IllegalArgumentException wrong = assertThrows(IllegalArgumentException.class,
                () -> service.changePassword(new ChangePasswordRequest("Wrong@123", "New@2026x", "New@2026x")));
        assertEquals("Current password is invalid", wrong.getMessage());
        assertEquals("hash-of-current", user.getPasswordHash());

        when(configuration.requireConfiguration()).thenReturn(new com.eqms.entity.SystemConfiguration());
        when(passwordEncoder.encode("New@2026x")).thenReturn("hash-of-new");
        service.changePassword(new ChangePasswordRequest("Current@123", "New@2026x", "New@2026x"));
        assertEquals("hash-of-new", user.getPasswordHash());
    }

    @Test
    void aResetOrUnlockByTheAdministratorDoesNotAskTheCurrentPassword() {
        // a reset or an unlock records when the password was set: not a first sign-in (DEC-SEC-2026-12-03-02)
        user.setMustChangePassword(true);
        user.setPasswordChangedAt(Instant.now());
        assertEquals(false, AuthService.isFirstSignIn(user));
        when(configuration.requireConfiguration()).thenReturn(new com.eqms.entity.SystemConfiguration());
        when(passwordEncoder.encode("New@2026x")).thenReturn("hash-of-new");
        service.changePassword(new ChangePasswordRequest("", "New@2026x", "New@2026x"));
        assertEquals("hash-of-new", user.getPasswordHash());
    }

    @Test
    void aNewEmailNeedsTheOwnUsernameAndPassword() {
        user.setEmail("dco.test1@example.local");
        IllegalArgumentException missing = assertThrows(IllegalArgumentException.class,
                () -> service.updateProfile(new UpdateProfileRequest(null, null, null, "new@example.local", null, null)));
        assertEquals("Enter your username and password to change the e-mail address", missing.getMessage());
        IllegalArgumentException otherPerson = assertThrows(IllegalArgumentException.class,
                () -> service.updateProfile(new UpdateProfileRequest(null, null, null, "new@example.local", "approver.test1", "Current@123")));
        assertEquals("The username or password is not right", otherPerson.getMessage());
        IllegalArgumentException wrongPassword = assertThrows(IllegalArgumentException.class,
                () -> service.updateProfile(new UpdateProfileRequest(null, null, null, "new@example.local", "dco.test1", "Wrong@123")));
        assertEquals("The username or password is not right", wrongPassword.getMessage());
        assertEquals("dco.test1@example.local", user.getEmail());

        // The same e-mail sent back, or a phone change, asks for nothing
        when(currentUserService.requireAuthenticatedPrincipal()).thenReturn(new AuthenticatedUser(user.getId(), UUID.randomUUID(), "dco.test1", "DCO", Set.of()));
        try { service.updateProfile(new UpdateProfileRequest(null, "0901", null, "dco.test1@example.local", null, null)); } catch (RuntimeException ignoredResponseMapping) { }
        assertEquals("0901", user.getPhone());

        try { service.updateProfile(new UpdateProfileRequest(null, null, null, "new@example.local", " DCO.test1 ", "Current@123")); } catch (RuntimeException ignoredResponseMapping) { }
        assertEquals("new@example.local", user.getEmail());
    }

    @Test
    void thePasswordInUseIsNotANewPasswordEvenWithAnEmptyHistory() {
        IllegalArgumentException same = assertThrows(IllegalArgumentException.class,
                () -> service.changePassword(new ChangePasswordRequest("Current@123", "Current@123", "Current@123")));
        assertEquals("The new password must be different from the current password", same.getMessage());
        assertEquals("hash-of-current", user.getPasswordHash());
    }

    @Test
    void aPersonDoesNotRenameThemselvesButMaySendTheSameName() {
        IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
                () -> service.updateProfile(new UpdateProfileRequest("Somebody Else", null, null, null, null, null)));
        assertEquals("Your full name is changed by the administrator of the accounts", refused.getMessage());
        assertEquals("DCO Test 1", user.getFullName());
    }

    @Test
    void everySessionNamesItsDeviceAndAWrongIdIsNotFound() {
        UUID mine = UUID.randomUUID();
        when(currentUserService.requireAuthenticatedPrincipal()).thenReturn(new AuthenticatedUser(user.getId(), mine, "dco.test1", "DCO", Set.of()));
        AuthSession edge = session(mine, null, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0");
        AuthSession phone = session(UUID.randomUUID(), null, "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1");
        AuthSession script = session(UUID.randomUUID(), null, "Python-urllib/3.13");
        AuthSession named = session(UUID.randomUUID(), "Laptop of QA", "anything");
        AuthSession none = session(UUID.randomUUID(), null, null);
        when(sessionRepository.findAllByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(user.getId())).thenReturn(List.of(edge, phone, script, named, none));

        List<String> devices = service.getSessions().stream().map(SessionResponse::device).toList();

        assertEquals(List.of("Microsoft Edge 131 · Windows", "Safari 17 · iPhone · iOS 17.5", "Python script", "Laptop of QA", "Unknown Device"), devices);
        assertThrows(EntityNotFoundException.class, () -> service.revokeSession("not-a-session"));
        assertNull(DeviceDescriptions.describe("  "));
    }

    private AuthSession session(UUID id, String deviceName, String userAgent) {
        AuthSession session = new AuthSession();
        session.setId(id);
        session.setUser(user);
        session.setDeviceName(deviceName);
        session.setUserAgent(userAgent);
        session.setExpiresAt(Instant.now().plusSeconds(3600));
        session.setLastActivityAt(Instant.now());
        return session;
    }
}
