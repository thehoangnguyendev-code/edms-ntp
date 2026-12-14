package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.integrity.IntegritySealService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class IntegritySealControllerTest {

    private final IntegritySealService service = mock(IntegritySealService.class);
    private final CurrentUserService currentUser = mock(CurrentUserService.class);
    private final PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
    private final IntegritySealController controller = new IntegritySealController(service, currentUser, permissions);
    private final UserAccount actor = mock(UserAccount.class);

    @Test
    void aPersonWithoutAuditTrailViewIsRefusedAndNothingIsRead() {
        when(currentUser.requireCurrentUser()).thenReturn(actor);
        when(permissions.hasAnyPermission(any(UserAccount.class), any(String[].class))).thenReturn(false);
        assertThatThrownBy(() -> controller.overview(1, 10, null, null, null, "seq", "desc")).isInstanceOf(AccessDeniedException.class);
        verify(service, never()).overview(anyInt(), anyInt(), any());
    }

    @Test
    void aViewerGetsTheOverviewWithPagingThatNeverExceedsTheLimits() {
        when(currentUser.requireCurrentUser()).thenReturn(actor);
        when(permissions.hasAnyPermission(any(UserAccount.class), any(String[].class))).thenReturn(true);
        when(service.overview(anyInt(), anyInt(), any())).thenReturn(new IntegritySealService.Overview(true, "ML-DSA-65", 250, 1000, null, null, List.of(), 230));
        var body = controller.overview(0, 5000, null, null, null, "seq", "desc").getBody();
        assertThat(body.pagination().page()).isEqualTo(1);
        assertThat(body.pagination().limit()).isEqualTo(100);
        assertThat(body.pagination().totalPages()).isEqualTo(3);
        // the pages are those of the seals that match the search, not of all seals
        assertThat(body.pagination().total()).isEqualTo(230);
    }
}
