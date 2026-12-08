package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Online Records" (REPORT-PHASE2-2026-12-06, owner ticked B2c): the versions of the Online Records of Document Control: the record, the document it is kept for, the status of the version, who
 * edited, submitted and approved it, and when. A person needs the right to see every Online Record (documents.online_record.view or .manage, the same rule as the Online Records list: a person who is only
 * named on a record sees their own records on that screen, not here); the scope of the template decides the department or unit. Never a column: the file, its place in the storage, its checksum or the key of the editor.
 */
@Component
public class OnlineRecordReportMetadataProvider extends ReportSourceBase {
    public OnlineRecordReportMetadataProvider() {
        column("recordNumber", "Online Record Number", "r.record_no");
        column("recordName", "Online Record", "r.name");
        column("documentNumber", "Document Number", "d.document_number");
        column("versionNumber", "Version", "v.version_no");
        column("kind", "Version Kind", ReportQueryKit.words("v.kind"));
        column("status", "Version Status", ReportQueryKit.words("v.status"));
        column("savedAt", "Last Saved At", ReportQueryKit.timestamp("coalesce(v.saved_at, v.created_at)"));
        group("Document", "documentName", "Document Name", "d.document_name");
        group("Document", "revisionNumber", "Revision of the Document", "v.revision_number");
        group("Document", "documentType", "Document Type", "dt.name");
        group("Document", "department", "Department", "dep.name");
        group("Document", "businessUnit", "Business Unit", "bu.name");
        group("People", "editedBy", "Edited By", ReportQueryKit.person("v.edited_by"));
        group("People", "decidedBy", "Decided By", ReportQueryKit.person("v.decided_by"));
        group("People", "recordCreatedBy", "Record Created By", ReportQueryKit.person("r.created_by"));
        group("Dates", "createdAt", "Version Created At", ReportQueryKit.timestamp("v.created_at"));
        group("Dates", "submittedAt", "Submitted At", ReportQueryKit.timestamp("v.submitted_at"));
        group("Dates", "decidedAt", "Decided At", ReportQueryKit.timestamp("v.decided_at"));
        group("Dates", "recordCreatedAt", "Record Created At", ReportQueryKit.timestamp("r.created_at"));
        group("Reasons", "reason", "Reason", "v.reason");
        group("Reasons", "changeSummary", "Summary of the Change", "v.change_summary");
        group("Reasons", "rejectReason", "Reason for the Return", "v.reject_reason");
        group("Reasons", "discardReason", "Reason for Discarding", "v.discard_reason");
        dateColumn("savedAt"); dateColumn("createdAt"); dateColumn("submittedAt"); dateColumn("decidedAt"); dateColumn("recordCreatedAt");
        search("Search online records", "r.record_no", "r.name", "d.document_number", "d.document_name");
        lookup("status", "Version Status", "v.status");
        lookup("kind", "Version Kind", "v.kind");
        lookup("department", "Department", "dep.id");
        lookup("documentType", "Document Type", "dt.id");
        range("saved", "Saved", "savedAt", ReportQueryKit.day("coalesce(v.saved_at, v.created_at)"));
    }

    public String code() { return "ONLINE_RECORDS"; }
    public String name() { return "Online Records"; }
    public String description() { return "The versions of Online Records with the document, status, who edited, submitted and approved them, and when."; }
    public List<String> usePermissions() { return List.of("documents.online_record.view", "documents.online_record.manage"); }
    public String identityColumn() { return "v.id"; }
    public String defaultSort() { return "savedAt"; }
    public List<String> requiredFields() { return List.of("recordNumber", "versionNumber", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        String grants = ReportQueryKit.grants(actor, scopes, "bu.name", "dep.name",
                "(v.edited_by=? or v.decided_by=? or exists(select 1 from online_record_updaters m where m.record_id=r.id and m.user_id=?))",
                () -> List.of(actor.getId(), actor.getId(), actor.getId()), args);
        StringBuilder sql = new StringBuilder("""
                from online_record_versions v join online_records r on r.id=v.record_id join documents d on d.id=r.document_id
                left join departments dep on dep.id=d.department_id left join business_units bu on bu.id=d.business_unit_id
                left join document_types dt on dt.id=d.document_type_id where (
                """).append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
