package com.eqms;

import com.eqms.auth.CurrentUserService;
import com.eqms.controller.SecurityEligibleUsersController;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * /security/eligible-users answered "who holds permission X" for any signed-in user and any code. It is now limited to the
 * three codes the document pickers use, and to callers who hold a permission of a screen that has such a picker.
 */
@ExtendWith(MockitoExtension.class)
class SecurityEligibleUsersControllerTest {

    @Mock UserAccountRepository userAccountRepository;
    @Mock PermissionEvaluationService permissionEvaluationService;
    @Mock CurrentUserService currentUserService;

    SecurityEligibleUsersController controller;
    UserAccount caller;
    UserAccount candidate;

    @BeforeEach
    void setUp() {
        controller = new SecurityEligibleUsersController(userAccountRepository, permissionEvaluationService, currentUserService);
        caller = new UserAccount();
        candidate = new UserAccount();
        candidate.setId(UUID.randomUUID());
        candidate.setFullName("Candidate One");
        lenient().when(currentUserService.requireCurrentUser()).thenReturn(caller);
        lenient().when(userAccountRepository.findAllByStatus(UserStatus.Active)).thenReturn(List.of(candidate));
    }

    @Test
    void rejectsPermissionCodeNotInAllowList() {
        assertThatThrownBy(() -> controller.getEligibleUsers("documents.revision.publish", null))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(userAccountRepository);
    }

    @Test
    void rejectsCallerWithoutAnyRequesterPermission() {
        when(permissionEvaluationService.hasAnyPermission(eq(caller), any(String[].class))).thenReturn(false);
        assertThatThrownBy(() -> controller.getEligibleUsers("documents.revision.approve", null))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(userAccountRepository);
    }

    @Test
    void returnsCandidatesForAllowedCallerAndCode() {
        when(permissionEvaluationService.hasAnyPermission(eq(caller), any(String[].class))).thenReturn(true);
        when(permissionEvaluationService.hasPermission(candidate, "documents.revision.approve")).thenReturn(true);
        var result = controller.getEligibleUsers("documents.revision.approve", null);
        assertThat(result.getBody()).hasSize(1);
        assertThat(result.getBody().get(0).fullName()).isEqualTo("Candidate One");
    }

    @Test
    void allowListCoversTheCodesTheDocumentPickersUse() {
        assertThat(SecurityEligibleUsersController.ELIGIBLE_LOOKUP_REQUESTERS.keySet())
                .containsExactlyInAnyOrder("documents.document.view", "documents.revision.review", "documents.revision.approve");
    }
}
