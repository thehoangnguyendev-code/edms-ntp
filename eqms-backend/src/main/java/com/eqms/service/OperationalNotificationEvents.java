package com.eqms.service;

import java.util.List;

/**
 * The notices of the modules that compose their own title and text and hand them to the registry as they are (the placeholders title, message and
 * actionUrl): Reports, Backup &amp; Restore and the system alerts, those of the monitoring server included. Training Management has its own list ({@code TrainingNotificationEvents}). Seeded by
 * {@code NotificationEventCatalogBootstrap}; the Notifications Administration then controls them like any other event.
 */
public final class OperationalNotificationEvents {

    /** @param channels the channels the registry offers; an event whose e-mail cannot go through the outbox is in-app only */
    public record Event(String code, String name, String description, String module, String priority, String channels) {
    }

    public static final String REPORT_READY = "report.ready";
    public static final String REPORT_SCHEDULE_SUSPENDED = "report.schedule_suspended";
    public static final String BACKUP_ALERT = "backup.alert";
    public static final String STORAGE_USAGE_WARNING = "system.storage_usage_warning";
    public static final String RECALL_OVERDUE = "controlled_copy.recall_overdue";
    public static final String SYSTEM_MONITORING_ALERT = "system.monitoring_alert";
    public static final String REPORT_RUN_FAILED = "report.run_failed";
    /** DC-DUTY-REMINDERS-2026-12-01: the recurring duties of Document Control (SOP.0001 5.3.3, 5.3.4, 5.3.6), told to the Document Control Officers on the interval set in Document Properties. */
    public static final String REVIEW_PLAN_DUE = "document.review_plan_due";
    public static final String EFFECTIVE_LIST_DUE = "document.effective_list_due";
    public static final String CONTROLLED_COPY_LIST_DUE = "controlled_copy.list_due";

    private static final List<Event> ALL = List.of(
            new Event(REPORT_READY, "Report Ready", "A report is ready. The e-mail of a report you asked for yourself carries the file when it is small enough, and every notice has a link that downloads it after sign-in; the e-mail of a scheduled report is a link only.", "REPORTS", "MEDIUM", "IN_APP,EMAIL"),
            new Event(REPORT_SCHEDULE_SUSPENDED, "Scheduled Report Suspended", "A report schedule stopped running and will not run until it is resumed.", "REPORTS", "HIGH", "IN_APP,EMAIL"),
            new Event(BACKUP_ALERT, "Backup Alert", "Backup monitoring found a problem: a missing or failed backup job, the WAL archive or the NAS2 copy behind, a NAS filling up, a rehearsal overdue or a restore record waiting for a decision.", "BACKUP_RESTORE", "HIGH", "IN_APP,EMAIL"),
            new Event(STORAGE_USAGE_WARNING, "Storage Near Its Limit", "The object storage reached the warning level of the budget set in Configuration.", "SYSTEM", "HIGH", "IN_APP"),
            new Event(SYSTEM_MONITORING_ALERT, "System Monitoring Alert", "The monitoring server raised or cleared an alert: errors, disk, memory, jobs waiting, e-mail that failed, the integrity seals. Alerts that stop the application from sending (backend or database down) are e-mailed by the monitoring server itself.", "SYSTEM", "HIGH", "IN_APP,EMAIL"),
            new Event(RECALL_OVERDUE, "Recalled Controlled Copy Not Returned", "A printed controlled copy was recalled more than seven days ago and its destruction is not recorded. The holder and Document Control are reminded every seven days.", "CONTROLLED_COPIES", "HIGH", "IN_APP"),
            new Event(REPORT_RUN_FAILED, "Report Run Failed", "A report that a person asked for could not be produced. The person who asked is told.", "REPORTS", "HIGH", "IN_APP"),
            new Event("online_record.pending_approval", "Online Record Waiting for Approval", "An update of an online record was submitted: the approver named for the document is told.", "DOCUMENT_CONTROL", "MEDIUM", "IN_APP,EMAIL"),
            new Event("online_record.approved", "Online Record Update Approved", "An update of an online record was approved: the person who made it is told.", "DOCUMENT_CONTROL", "LOW", "IN_APP,EMAIL"),
            new Event("online_record.rejected", "Online Record Update Sent Back", "An update of an online record was sent back: the person who made it is told.", "DOCUMENT_CONTROL", "MEDIUM", "IN_APP,EMAIL"),
            new Event(REVIEW_PLAN_DUE, "Document Review Plan Due", "On the interval set in Document Properties (every 3 months by default), the Document Control Officers are given the documents whose periodic review falls in the coming months, to prepare the review plan (SOP.0001 5.3.6, APD.0001).", "DOCUMENT_CONTROL", "MEDIUM", "IN_APP,EMAIL"),
            new Event(EFFECTIVE_LIST_DUE, "Effective Document List Due", "On the interval set in Document Properties (every 12 months by default), the Document Control Officers are reminded to export the list of Effective documents from Reports (SOP.0001 5.3.3).", "DOCUMENT_CONTROL", "MEDIUM", "IN_APP,EMAIL"),
            new Event(CONTROLLED_COPY_LIST_DUE, "Controlled Copy List Due", "On the interval set in Document Properties (every month by default), the Document Control Officers are reminded to export the list of all Controlled Copies from Reports (SOP.0001 5.3.4).", "CONTROLLED_COPIES", "MEDIUM", "IN_APP,EMAIL"));

    private OperationalNotificationEvents() {
    }

    public static List<Event> all() {
        return ALL;
    }

    /** REPORT_READY (the code the delivery log keeps) is report.ready in the registry. */
    public static String reportRegistryCode(String reportEvent) {
        String rest = reportEvent == null ? "" : reportEvent.trim().toLowerCase(java.util.Locale.ROOT);
        return "report." + (rest.startsWith("report_") ? rest.substring("report_".length()) : rest);
    }
}
