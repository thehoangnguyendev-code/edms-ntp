package com.eqms.service.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.service.EffectivePermissionService;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** training.scope.view_all reads every department but never acts in one; training.scope.all keeps doing both. */
class TrainingScopeViewAllTest {

    private final EffectivePermissionService permissions = mock(EffectivePermissionService.class);
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final TrainingAccess access = new TrainingAccess(permissions, jdbc);
    private final UUID ownDepartment = UUID.randomUUID();
    private final UUID otherDepartment = UUID.randomUUID();
    private UserAccount user;

    @BeforeEach
    void setUp() {
        user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setStatus(UserStatus.Active);
        user.setDepartment("Quality");
        when(jdbc.queryForList(anyString(), org.mockito.ArgumentMatchers.eq(UUID.class), org.mockito.ArgumentMatchers.<Object>any())).thenReturn(List.of(ownDepartment));
    }

    private void holds(String... codes) {
        when(permissions.getEffectivePermissionCodes(user)).thenReturn(Set.of(codes));
    }

    @Test
    void viewAll_readsAnotherDepartment_butCannotActInIt() {
        holds("training.scope.view_all");
        assertThat(access.readsAllDepartments(user)).isTrue();
        assertThat(access.inReadScope(user, otherDepartment)).isTrue();
        access.requireReadScope(user, otherDepartment);
        assertThat(access.allDepartments(user)).isFalse();
        assertThat(access.inScope(user, otherDepartment)).isFalse();
        assertThatThrownBy(() -> access.requireScope(user, otherDepartment)).isInstanceOf(SecurityException.class);
    }

    @Test
    void ownDepartment_isReadAndActedIn_withoutAnyScopePermission() {
        holds("training.matrix.view");
        assertThat(access.readsAllDepartments(user)).isFalse();
        assertThat(access.inReadScope(user, ownDepartment)).isTrue();
        assertThat(access.inScope(user, ownDepartment)).isTrue();
        assertThat(access.inReadScope(user, otherDepartment)).isFalse();
        assertThatThrownBy(() -> access.requireReadScope(user, otherDepartment)).isInstanceOf(SecurityException.class);
    }

    @Test
    void theOlderScopeAll_stillReadsAndActsEverywhere() {
        holds("training.scope.all");
        assertThat(access.readsAllDepartments(user)).isTrue();
        assertThat(access.inScope(user, otherDepartment)).isTrue();
    }

    @Test
    void aSuspendedPerson_readsNothing() {
        user.setStatus(UserStatus.Suspended);
        holds("training.scope.view_all");
        assertThat(access.readsAllDepartments(user)).isFalse();
    }
}
