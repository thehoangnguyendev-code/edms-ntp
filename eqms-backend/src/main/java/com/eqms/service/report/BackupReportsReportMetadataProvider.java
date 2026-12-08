package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Backup Reports" (REPORT-PHASE2-2026-12-06, owner ticked B1): the reports the server's backup jobs send to EQMS (Backup History): the nightly database and file backups, the copy to NAS2
 * and the restore reports, with their status, times, size and the space left on the NAS. A person needs backup.module.view and the template is given to the whole system scope only.
 * Never a column: the report key, the allowed senders, the checksum, the place of the backup on the NAS, or the address the report came from.
 */
@Component
public class BackupReportsReportMetadataProvider extends ReportSourceBase {
    public BackupReportsReportMetadataProvider() {
        column("reportNumber", "Report Number", "b.report_number");
        column("kind", "Report Kind", ReportQueryKit.labelCase("b.kind", "DB", "Database", "FILES", "Files", "REPLICATE", "Copy to NAS2", "RESTORE", "Restore"));
        column("status", "Status", ReportQueryKit.labelCase("b.status", "SUCCESS", "Succeeded", "WARNING", "Warning", "FAILED", "Failed", "PASSED", "Passed",
                "PASSED_WITH_EXCEPTIONS", "Passed with Exceptions"));
        column("startedAt", "Started At", ReportQueryKit.timestamp("b.started_at"));
        column("finishedAt", "Finished At", ReportQueryKit.timestamp("b.finished_at"));
        group("Size", "durationSeconds", "Duration (Seconds)", "round(extract(epoch from (b.finished_at - b.started_at)))");
        group("Size", "sizeGb", "Size (GB)", "round(b.size_bytes / 1073741824.0, 3)");
        group("Size", "fileCount", "Number of Files", "b.file_count");
        group("NAS", "nasFreeGb", "NAS Free Space (GB)", "round(b.nas_free_bytes / 1073741824.0, 1)");
        group("NAS", "nasTotalGb", "NAS Total Space (GB)", "round(b.nas_total_bytes / 1073741824.0, 1)");
        group("NAS", "nasFreePercent", "NAS Free Space (%)", "case when b.nas_total_bytes > 0 then round(100.0 * b.nas_free_bytes / b.nas_total_bytes, 1) end");
        group("Server", "host", "Server", "b.host");
        group("Server", "receivedAt", "Received At", ReportQueryKit.timestamp("b.received_at"));
        group("Message", "message", "Message of the Job", "b.message");
        dateColumn("startedAt"); dateColumn("finishedAt"); dateColumn("receivedAt");
        search("Search backup reports", "b.report_number", "b.message", "b.host");
        lookup("kind", "Report Kind", "b.kind");
        lookup("status", "Status", "b.status");
        range("started", "Started", "startedAt", ReportQueryKit.day("b.started_at"));
    }

    public String code() { return "BACKUP_REPORTS"; }
    public String name() { return "Backup Reports"; }
    public String category() { return BACKUP_AND_RESTORE; }
    public String description() { return "The reports of the server's backup jobs: database and file backups, copy to NAS2 and restores, with status, times, size and NAS space."; }
    public List<String> usePermissions() { return List.of("backup.module.view"); }
    public List<String> allowedScopes() { return List.of("SYSTEM"); }
    public String identityColumn() { return "b.id"; }
    public String defaultSort() { return "startedAt"; }
    public List<String> requiredFields() { return List.of("reportNumber", "kind", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        ReportQueryKit.requireSystemScope(scopes);
        List<Object> args = new ArrayList<>();
        StringBuilder sql = new StringBuilder("from backup_reports b where true");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
