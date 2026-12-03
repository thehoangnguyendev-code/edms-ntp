package com.eqms.service.dashboard;

import com.eqms.dto.dashboard.DashboardAttentionItem;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** "Needs attention" lists only cards the person may open, only figures above zero, most urgent first, and says when a card failed (DEC-DASH-2026-12-03-02). */
class DashboardAttentionServiceTest {

    private final UserAccount user = new UserAccount();
    private final PermissionEvaluationService permissions = mock(PermissionEvaluationService.class);
    private final AtomicInteger loads = new AtomicInteger();

    private DashboardAttentionService service(Set<String> granted) {
        when(permissions.hasAnyPermission(eq(user), any(String[].class))).thenAnswer(call -> {
            Object[] codes = call.getArguments();
            for (int i = 1; i < codes.length; i++) if (granted.contains(String.valueOf(codes[i]))) return true;
            return false;
        });
        DashboardInsightService.Source source = () -> List.of(
                new DashboardInsightService.Card("doc-stuck-revisions", "Document Control", List.of("documents.module.view"),
                        u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("doc-stuck-revisions").value(70).build(); }),
                new DashboardInsightService.Card("doc-review-due", "Document Control", List.of("documents.module.view"),
                        u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("doc-review-due").value(6).bucket("OVERDUE", 6).bucket("DUE_30", 0).build(); }),
                new DashboardInsightService.Card("training-self-reading", "Training Management", List.of("training.activity.view"),
                        u -> { loads.incrementAndGet(); return DashboardInsightService.Insight.of("training-self-reading").value(13).bucket("NOT_READ", 13).bucket("OVERDUE", 0).build(); }),
                new DashboardInsightService.Card("security-sod-violations", "Security & Authorization", List.of("security.sod.view"),
                        u -> { throw new IllegalStateException("scan table missing"); }));
        return new DashboardAttentionService(new DashboardInsightService(List.of(source), permissions));
    }

    @Test
    void listsFiguresAboveZeroMostUrgentFirst() {
        List<DashboardAttentionItem> items = service(Set.of("documents.module.view", "training.activity.view")).attention(user);
        // review overdue is critical and comes before the stuck revisions; self-reading has no overdue person, so it is not listed
        assertThat(items).containsExactly(
                new DashboardAttentionItem("doc-review-due", "CRITICAL", 6L, false),
                new DashboardAttentionItem("doc-stuck-revisions", "WARNING", 70L, false));
    }

    @Test
    void neverReadsACardThePersonMayNotOpen() {
        assertThat(service(Set.of()).attention(user)).isEmpty();
        assertThat(loads.get()).isZero();
    }

    @Test
    void aCardThatFailsIsListedAsFailedNotLeftOut() {
        List<DashboardAttentionItem> items = service(Set.of("security.sod.view")).attention(user);
        assertThat(items).containsExactly(new DashboardAttentionItem("security-sod-violations", "WARNING", null, true));
    }

}
