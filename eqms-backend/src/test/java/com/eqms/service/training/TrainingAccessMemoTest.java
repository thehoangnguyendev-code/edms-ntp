package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.service.EffectivePermissionService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A batch run works out the permissions of a person once; a request outside a run always asks again, so a changed permission applies at once. */
class TrainingAccessMemoTest {

    private final EffectivePermissionService permissions = mock(EffectivePermissionService.class);
    private final TrainingAccess access = new TrainingAccess(permissions, mock(JdbcTemplate.class));

    private UserAccount person() {
        UserAccount user = mock(UserAccount.class);
        when(user.getId()).thenReturn(UUID.randomUUID());
        when(user.getStatus()).thenReturn(UserStatus.Active);
        when(permissions.getEffectivePermissionCodes(user)).thenReturn(Set.of("training.requirement.prepare"));
        return user;
    }

    @Test
    void insideARunThePermissionsOfAPersonAreWorkedOutOnce() {
        UserAccount user = person();
        try (var run = access.rememberCodes()) {
            assertThat(access.has(user, "training.requirement.prepare")).isTrue();
            assertThat(access.has(user, "training.record.export")).isFalse();
        }
        verify(permissions, times(1)).getEffectivePermissionCodes(user);
    }

    @Test
    void afterTheRunAndOutsideItThePermissionsAreAskedAgain() {
        UserAccount user = person();
        try (var run = access.rememberCodes()) {
            access.codes(user);
        }
        when(permissions.getEffectivePermissionCodes(user)).thenReturn(Set.of());
        assertThat(access.codes(user)).isEmpty();
        assertThat(access.codes(user)).isEmpty();
        verify(permissions, times(3)).getEffectivePermissionCodes(user);
    }
}
