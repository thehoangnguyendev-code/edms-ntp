package com.eqms.service;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** MONITORING-ALERTS-2026-12-13: what the monitoring server raises goes out as a notification of the system, in both languages. */
class MonitoringAlertNotifierTest {

    private final NotificationDispatcher dispatcher = mock(NotificationDispatcher.class);
    private final MonitoringAlertNotifier notifier = new MonitoringAlertNotifier(dispatcher);

    private static MonitoringAlertNotifier.Alert alert(String status, String name) {
        return new MonitoringAlertNotifier.Alert(status,
                Map.of("alertname", name, "severity", "critical"),
                Map.of("summary", "Đĩa còn dưới 15%", "summary_en", "Less than 15% of the disk is free"),
                Instant.parse("2026-12-13T01:02:03Z"), Instant.parse("2026-12-13T02:00:00Z"));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, String>> send(List<MonitoringAlertNotifier.Alert> alerts) {
        notifier.send(alerts);
        ArgumentCaptor<Map<String, String>> variables = ArgumentCaptor.forClass(Map.class);
        verify(dispatcher, times(alerts.size())).dispatchIndependently(eq("system.monitoring_alert"), anyList(), variables.capture());
        return variables.getAllValues();
    }

    @Test
    void aFiringAlertIsToldWithItsTimeAndSeverityInBothLanguages() {
        Map<String, String> told = send(List.of(alert("firing", "EqmsDiskAlmostFull"))).get(0);

        assertThat(told.get("title")).isEqualTo("System alert: Less than 15% of the disk is free");
        assertThat(told.get("titleVi")).isEqualTo("Cảnh báo hệ thống: Đĩa còn dưới 15%");
        assertThat(told.get("message")).contains("Critical, since 13/12/2026 08:02:03");
        assertThat(told.get("messageVi")).contains("Nghiêm trọng, từ 13/12/2026 08:02:03");
        // the bell and the pop-up do not say the sentence twice
        assertThat(told).containsEntry("inAppTitle", "System alert").containsEntry("inAppTitleVi", "Cảnh báo hệ thống");
        assertThat(told.get("actionUrl")).isEqualTo("/system-administration/system-info");
    }

    @Test
    void aResolvedAlertSaysItIsOverAndWhen() {
        Map<String, String> told = send(List.of(alert("resolved", "EqmsDiskAlmostFull"))).get(0);

        assertThat(told.get("title")).startsWith("Resolved: ");
        assertThat(told.get("titleVi")).startsWith("Đã hết cảnh báo: ");
        assertThat(told.get("message")).contains("13/12/2026 09:00:00");
    }

    @Test
    void aBackupAlertOpensTheBackupOverview() {
        assertThat(send(List.of(alert("firing", "EqmsBackupAlertOpen"))).get(0).get("actionUrl")).isEqualTo("/backup-restore/overview");
    }

    @Test
    void anAlertWithoutAnEnglishTextStillSaysSomething() {
        var bare = new MonitoringAlertNotifier.Alert("firing", Map.of("alertname", "EqmsNew"), Map.of("summary", "Có lỗi"), null, null);

        Map<String, String> told = send(List.of(bare)).get(0);

        assertThat(told.get("title")).isEqualTo("System alert: EqmsNew");
        assertThat(told.get("titleVi")).isEqualTo("Cảnh báo hệ thống: Có lỗi");
    }
}
