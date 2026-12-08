package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Restore Records" (REPORT-PHASE2-2026-12-06, owner ticked B1): the records of the restores made by IT (Restore Records): what was restored and how it checked, who recorded it
 * and who decided on it. The figures come from the restore report, never from what a person typed. A person needs backup.module.view; the template is given to the whole system scope only.
 * Never a column: the place of the evidence on the NAS, the signature id, or the address the report came from.
 */
@Component
public class RestoreRecordsReportMetadataProvider extends ReportSourceBase {
    private static String figure(String key) {
        return "case when b.details->>'" + key + "' ~ '^[0-9]+$' then (b.details->>'" + key + "')::bigint end";
    }

    public RestoreRecordsReportMetadataProvider() {
        column("recordNumber", "Restore Record Number", "rr.record_number");
        column("mode", "Restore Type", ReportQueryKit.labelCase("rr.mode", "REHEARSAL", "Rehearsal", "PRODUCTION", "Production Restore"));
        column("result", "Result", ReportQueryKit.labelCase("rr.result", "PASSED", "Passed", "PASSED_WITH_EXCEPTIONS", "Passed with Exceptions", "FAILED", "Failed"));
        column("status", "Record Status", ReportQueryKit.labelCase("rr.status", "PENDING_APPROVAL", "Pending Approval", "APPROVED", "Approved", "REJECTED", "Rejected"));
        column("performedAt", "Performed At", ReportQueryKit.timestamp("rr.performed_at"));
        group("Report", "reportNumber", "Backup Report Number", "b.report_number");
        group("Report", "server", "Server", "b.host");
        group("Check", "referenced", "Files Referenced", figure("referenced"));
        group("Check", "missing", "Files Missing", figure("missing"));
        group("Check", "acceptedMissing", "Missing but Accepted", figure("acceptedMissing"));
        group("Check", "contentChecked", "Contents Checked", figure("contentChecked"));
        group("Check", "differs", "Contents Different", figure("differs"));
        group("People", "recordedBy", "Recorded By", ReportQueryKit.person("rr.recorded_by"));
        group("People", "decidedBy", "Decided By", ReportQueryKit.person("rr.decided_by"));
        group("Dates", "recordedAt", "Recorded At", ReportQueryKit.timestamp("rr.recorded_at"));
        group("Dates", "decidedAt", "Decided At", ReportQueryKit.timestamp("rr.decided_at"));
        group("Reason", "reason", "Reason for the Restore", "rr.reason");
        group("Reason", "decisionComment", "Decision Comment", "rr.decision_comment");
        dateColumn("performedAt"); dateColumn("recordedAt"); dateColumn("decidedAt");
        search("Search restore records", "rr.record_number", "b.report_number");
        lookup("mode", "Restore Type", "rr.mode");
        lookup("result", "Result", "rr.result");
        lookup("status", "Record Status", "rr.status");
        range("performed", "Performed", "performedAt", ReportQueryKit.day("rr.performed_at"));
    }

    public String code() { return "RESTORE_RECORDS"; }
    public String name() { return "Restore Records"; }
    public String category() { return BACKUP_AND_RESTORE; }
    public String description() { return "The restores made by IT with their result and check figures, and who recorded and decided on each."; }
    public List<String> usePermissions() { return List.of("backup.module.view"); }
    public List<String> allowedScopes() { return List.of("SYSTEM"); }
    public String identityColumn() { return "rr.id"; }
    public String defaultSort() { return "performedAt"; }
    public List<String> requiredFields() { return List.of("recordNumber", "mode", "result"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        ReportQueryKit.requireSystemScope(scopes);
        List<Object> args = new ArrayList<>();
        StringBuilder sql = new StringBuilder("from restore_records rr join backup_reports b on b.id=rr.backup_report_id where true");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
