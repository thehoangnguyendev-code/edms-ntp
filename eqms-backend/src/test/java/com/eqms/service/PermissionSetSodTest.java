package com.eqms.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.AccessProfilePermissionSet;
import com.eqms.entity.Permission;
import com.eqms.entity.PermissionSet;
import com.eqms.entity.PermissionSetItem;
import com.eqms.entity.RoleDefinition;
import com.eqms.entity.SodConstraint;
import com.eqms.entity.UserAccessProfile;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.AccessProfilePermissionSetRepository;
import com.eqms.repository.PermissionRepository;
import com.eqms.repository.PermissionSetItemRepository;
import com.eqms.repository.PermissionSetRepository;
import com.eqms.repository.SodConstraintRepository;
import com.eqms.repository.UserAccessProfileRepository;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Saving a Permission Set may not give a person who holds it both permissions of a blocking Segregation of Duties rule. */
class PermissionSetSodTest {

    private final PermissionSetItemRepository items = mock(PermissionSetItemRepository.class);
    private final PermissionRepository permissions = mock(PermissionRepository.class);
    private final AccessProfilePermissionSetRepository links = mock(AccessProfilePermissionSetRepository.class);
    private final UserAccessProfileRepository assignments = mock(UserAccessProfileRepository.class);
    private final SodConstraintRepository rules = mock(SodConstraintRepository.class);
    private final EffectivePermissionService effective = mock(EffectivePermissionService.class);
    private final PermissionSetRepository sets = mock(PermissionSetRepository.class);
    private final CurrentUserService currentUser = mock(CurrentUserService.class);
    private final PermissionEvaluationService evaluation = mock(PermissionEvaluationService.class);
    private final PermissionSetService service = new PermissionSetService(sets, items, permissions, links, assignments,
            currentUser, mock(AuditTrailService.class), evaluation, mock(SecurityChangeSignatureService.class), rules, effective);

    private final PermissionSet set = new PermissionSet();
    private final UserAccount holder = new UserAccount();

    @BeforeEach
    void onePersonHoldsTheSetThroughAProfile_andAlreadyManagesMatrices() {
        org.springframework.test.util.ReflectionTestUtils.setField(set, "id", UUID.randomUUID());
        set.setName("Matrix set");
        holder.setId(UUID.randomUUID());
        holder.setFullName("Alice QA");
        holder.setStatus(UserStatus.Active);
        RoleDefinition profile = new RoleDefinition();
        profile.setId(UUID.randomUUID());
        profile.setActive(true);
        AccessProfilePermissionSet link = mock(AccessProfilePermissionSet.class);
        when(link.getAccessProfile()).thenReturn(profile);
        when(links.findByPermissionSetId(set.getId())).thenReturn(List.of(link));
        UserAccessProfile assignment = mock(UserAccessProfile.class);
        when(assignment.getUser()).thenReturn(holder);
        when(assignments.findByAccessProfileId(profile.getId())).thenReturn(List.of(assignment));
        when(effective.getEffectivePermissionCodes(holder)).thenReturn(Set.of("training.matrix.manage"));

        SodConstraint rule = new SodConstraint();
        rule.setName("Manage vs Approve Training Matrix");
        rule.setPermissionCodeA("training.matrix.manage");
        rule.setPermissionCodeB("training.matrix.approve");
        rule.setSeverity("BLOCK");
        when(rules.findActiveConstraintsInvolvingAny(any())).thenReturn(List.of(rule));
        when(permissions.findAll()).thenReturn(List.of(permission("training.matrix.approve"), permission("training.matrix.view")));
    }

    private static Permission permission(String code) {
        Permission permission = new Permission();
        permission.setCode(code);
        return permission;
    }

    @Test
    void addingThePermissionThatCompletesABlockingPair_isRefused_andNothingIsChanged() {
        assertThatThrownBy(() -> service.replaceManagedSetItems(set, List.of("training.matrix.approve"), holder))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Alice QA").hasMessageContaining("Manage vs Approve Training Matrix");
        verify(items, never()).deleteAllByPermissionSet_Id(set.getId());
        verify(items, never()).save(any(PermissionSetItem.class));
    }

    @Test
    void theScreenOfPermissionSetsIsRefusedTheSameWay_beforeAnythingIsWritten() {
        when(currentUser.requireCurrentUser()).thenReturn(holder);
        when(evaluation.hasPermission(any(), any(String.class))).thenReturn(true);
        when(evaluation.hasAnyPermission(any(), any(String[].class))).thenReturn(true);
        when(sets.findById(set.getId())).thenReturn(java.util.Optional.of(set));
        set.setActive(true);

        assertThatThrownBy(() -> service.update(set.getId(),
                new com.eqms.dto.user.PermissionSetRequest("Matrix set", null, null, true, List.of("training.matrix.approve"), "reason", "token")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Alice QA");
        verify(items, never()).deleteAllByPermissionSet_Id(set.getId());
    }

    @Test
    void addingAPermissionOfNoPair_isAllowed() {
        assertThatCode(() -> service.replaceManagedSetItems(set, List.of("training.matrix.view"), holder)).doesNotThrowAnyException();
    }

    @Test
    void aConflictThePersonAlreadyHas_doesNotStopOtherEdits() {
        when(effective.getEffectivePermissionCodes(holder)).thenReturn(Set.of("training.matrix.manage", "training.matrix.approve"));

        assertThatCode(() -> service.replaceManagedSetItems(set, List.of("training.matrix.approve", "training.matrix.view"), holder)).doesNotThrowAnyException();
    }
}
