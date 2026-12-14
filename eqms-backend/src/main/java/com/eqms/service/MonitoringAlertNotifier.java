package com.eqms.service;

import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * MONITORING-ALERTS-2026-12-13: what the monitoring server (Alertmanager) raises is told through the notification registry, so the administrator sets its wording,
 * recipients and channels like any other notice. The alerts that mean the application itself cannot send (backend or database down) are not sent here: the
 * monitoring server e-mails those itself (deploy/monitoring/alertmanager.yml).
 */
@Service
public class MonitoringAlertNotifier {

    /** One alert of an Alertmanager webhook; only what the notice says. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Alert(String status, Map<String, String> labels, Map<String, String> annotations, Instant startsAt, Instant endsAt) {
    }

    /** More alerts than this in one call are not a list anybody reads; the monitoring server keeps them all. */
    private static final int MOST_PER_CALL = 50;

    private final NotificationDispatcher dispatcher;

    public MonitoringAlertNotifier(NotificationDispatcher dispatcher) {
        this.dispatcher = dispatcher;
    }

    public void send(List<Alert> alerts) {
        if (alerts == null) return;
        alerts.stream().limit(MOST_PER_CALL).forEach(alert ->
                // the recipients are those of the policy of the event
                dispatcher.dispatchIndependently(OperationalNotificationEvents.SYSTEM_MONITORING_ALERT, List.of(), variables(alert)));
    }

    private static Map<String, String> variables(Alert alert) {
        Map<String, String> labels = alert.labels() == null ? Map.of() : alert.labels();
        Map<String, String> annotations = alert.annotations() == null ? Map.of() : alert.annotations();
        String name = text(labels.get("alertname"), "Alert");
        String english = text(annotations.get("summary_en"), name);
        String vietnamese = text(annotations.get("summary"), english);
        boolean resolved = "resolved".equalsIgnoreCase(alert.status());
        boolean critical = "critical".equalsIgnoreCase(labels.get("severity"));
        String when = DateTimeFormatUtils.formatDateTime(resolved ? alert.endsAt() : alert.startsAt());

        Map<String, String> variables = NotificationDispatcher.noticeVariables(
                clip((resolved ? "Resolved: " : "System alert: ") + english),
                english + ". " + (resolved ? "Resolved at " : (critical ? "Critical" : "Warning") + ", since ") + text(when, "-") + ".",
                name.startsWith("EqmsBackup") ? "/backup-restore/overview" : "/system-administration/system-info");
        variables.put("titleVi", clip((resolved ? "Đã hết cảnh báo: " : "Cảnh báo hệ thống: ") + vietnamese));
        // the bell and the pop-up say it once: what happened is the text
        variables.put("inAppTitle", resolved ? "Alert resolved" : "System alert");
        variables.put("inAppTitleVi", resolved ? "Đã hết cảnh báo" : "Cảnh báo hệ thống");
        variables.put("messageVi", vietnamese + ". " + (resolved ? "Hết lúc " : (critical ? "Nghiêm trọng" : "Cảnh báo") + ", từ ") + text(when, "-") + ".");
        return variables;
    }

    private static String text(String value, String fallback) {
        return StringUtils.hasText(value) ? value.trim() : fallback;
    }

    /** The title of a notification holds 255 characters. */
    private static String clip(String value) {
        return value.length() <= 255 ? value : value.substring(0, 255);
    }
}
