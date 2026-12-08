package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardInsightResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A card is listed and counted only for a holder of one of the permissions of the screen it summarises (DASH-INSIGHTS-2026-12-03). */
class DashboardInsightServiceTest {

    private final UserAccount user = new UserAccount();
    private final PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
    private final AtomicInteger loads = new AtomicInteger();

    private DashboardInsightService service() {
        DashboardInsightService.Source source = () -> List.of(
                new DashboardInsightService.Card("doc-review-due", "Document Control", List.of("documents.module.view"),
                        u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("doc-review-due").value(3).build(); }),
                new DashboardInsightService.Card("security-mfa-not-enabled", "Security & Authorization", List.of("settings.user.view"),
                        u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("security-mfa-not-enabled").value(1).build(); }));
        return new DashboardInsightService(List.of(source), permissions);
    }

    @Test
    void listsOnlyTheCardsOfTheScreensThePersonMayOpen() {
        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenAnswer(call -> {
            Object[] codes = call.getArguments();
            for (int i = 1; i < codes.length; i++) if ("documents.module.view".equals(codes[i])) return true;
            return false;
        });
        assertThat(service().available(user)).containsExactly("doc-review-due");
    }

    @Test
    void aCardOutsideThePersonsPermissionsIsRefusedWithoutCountingAnything() {
        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenReturn(false);
        assertThatThrownBy(() -> service().load(user, "security-mfa-not-enabled")).isInstanceOf(AccessDeniedException.class);
        assertThat(loads.get()).isZero();
    }

    @Test
    void anUnknownCardIsABadRequestNotAnEmptyCard() {
        assertThatThrownBy(() -> service().load(user, "no-such-card"))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("DASHBOARD_CARD_UNKNOWN");
        assertThat(loads.get()).isZero();
    }

    @Test
    void anAllowedCardIsCounted() {
        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenReturn(true);
        DashboardInsightResponse response = service().load(user, "doc-review-due");
        assertThat(response.value()).isEqualTo(3L);
        assertThat(response.items()).isEmpty();
        assertThat(response.series()).isEmpty();
        assertThat(loads.get()).isEqualTo(1);
    }

    @Test
    void aCardThatNeedsASecondPermissionIsNeitherListedNorCountedWithTheFirstAlone() {
        DashboardInsightService.Source source = () -> List.of(new DashboardInsightService.Card("audit-by-module", "Audit Trail", List.of("audittrail.module.view"),
                u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("audit-by-module").value(1).build(); }, "dashboard.admin.view"));
        DashboardInsightService service = new DashboardInsightService(List.of(source), permissions);
        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenReturn(true);
        assertThat(service.available(user)).isEmpty();
        assertThatThrownBy(() -> service.load(user, "audit-by-module")).isInstanceOf(AccessDeniedException.class);
        assertThat(loads.get()).isZero();

        when(permissions.hasPermission(user, "dashboard.admin.view")).thenReturn(true);
        assertThat(service.available(user)).containsExactly("audit-by-module");
        assertThat(service.load(user, "audit-by-module").value()).isEqualTo(1L);

        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenReturn(false);
        assertThat(service.available(user)).as("the admin permission alone does not open the Audit Trail").isEmpty();
    }

    @Test
    void twoCardsWithTheSameKeyStopTheApplicationFromStarting() {
        DashboardInsightService.Source twice = () -> List.of(
                new DashboardInsightService.Card("doc-review-due", "Document Control", List.of("a"), u -> null),
                new DashboardInsightService.Card("doc-review-due", "Document Control", List.of("b"), u -> null));
        assertThatThrownBy(() -> new DashboardInsightService(List.of(twice), permissions)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void aShareIsRoundedToOneDecimalAndNullWithoutAWhole() {
        assertThat(DashboardInsightService.percentOf(1, 3)).isEqualTo(33.3);
        assertThat(DashboardInsightService.percentOf(0, 0)).isNull();
    }
}
