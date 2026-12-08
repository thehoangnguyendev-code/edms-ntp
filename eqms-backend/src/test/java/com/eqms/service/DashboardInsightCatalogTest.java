package com.eqms.service;

import com.eqms.service.dashboard.DashboardInsightService;
import com.eqms.service.dashboard.DocumentControlInsights;
import com.eqms.service.dashboard.OperationsInsights;
import com.eqms.service.dashboard.OversightInsights;
import com.eqms.service.dashboard.TrainingInsights;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Every module card can be kept in a saved dashboard layout, names a menu module, and is closed behind at least one permission. */
class DashboardInsightCatalogTest {

    private static final Set<String> MENU_MODULES = Set.of("Document Control", "Training Management", "Reports", "Audit Trail", "Security & Authorization",
            "System Administration", "Application Settings", "Backup & Restore", "Self-Service");

    @Test
    void everyCardIsAllowedInASavedLayoutAndGuardedByAPermission() {
        List<DashboardInsightService.Card> cards = new java.util.ArrayList<>();
        cards.addAll(new DocumentControlInsights(null, null, null, null, null, null, null).cards());
        cards.addAll(new TrainingInsights(null, null, null, null).cards());
        cards.addAll(new OversightInsights(null, null, null).cards());
        cards.addAll(new OperationsInsights(null, null, null).cards());

        Set<String> keys = new HashSet<>();
        for (DashboardInsightService.Card card : cards) {
            assertThat(keys.add(card.key())).as(card.key()).isTrue();
            assertThat(UserUiPreferenceService.DASHBOARD_WIDGET_IDS).as(card.key()).contains(card.key());
            assertThat(card.anyOf()).as(card.key()).isNotEmpty();
            assertThat(MENU_MODULES).as(card.key()).contains(card.module());
        }
        assertThat(cards).hasSize(32);
        // DEC-DASH-2026-12-08-02: the two system-wide audit cards need the administrative permission on top
        assertThat(cards.stream().filter(card -> "dashboard.admin.view".equals(card.alsoRequires())).map(DashboardInsightService.Card::key))
                .containsExactlyInAnyOrder("audit-by-module", "audit-configuration-changes");
        // cards taken off the library (DEC-DASH-2026-12-03-02 amendment 10) stay allowed, so a layout saved with them can still be saved
        assertThat(UserUiPreferenceService.DASHBOARD_WIDGET_IDS).contains("report-top-types", "system-announcements-active", "system-maintenance-state",
                "user-pending-review", "pending-work", "document-activity", "backup-failed", "backup-restore-rehearsal", "backup-size-trend", "notifications-unread");
        assertThat(keys).doesNotContain("report-top-types", "system-announcements-active", "system-maintenance-state");
    }

    @Test
    void everyNeedsAttentionRuleReadsACardOfTheLibrary() {
        assertThat(UserUiPreferenceService.DASHBOARD_WIDGET_IDS).containsAll(com.eqms.service.dashboard.DashboardAttentionService.ruleKeys());
    }
}
