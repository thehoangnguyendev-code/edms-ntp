package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Executed Records" (REPORT-PHASE2-2026-12-06, owner ticked B2d): the filled-in forms kept as records (Scanned Records): the form, how it was captured, who filled and approved it, and why one was
 * rejected. A person needs documents.form.view_executed_records; the scope of the template decides the department or unit of the form. Never a column: the file, its name, its place in the storage or its checksum.
 */
@Component
public class ExecutedRecordReportMetadataProvider extends ReportSourceBase {
    public ExecutedRecordReportMetadataProvider() {
        column("recordNumber", "Executed Record Number", "er.record_number");
        column("formNumber", "Form Document Number", "d.document_number");
        column("formName", "Form Name", "d.document_name");
        column("formRevision", "Form Revision", "fr.revision_number");
        column("captureMethod", "Captured By", ReportQueryKit.words("er.capture_method"));
        column("status", "Status", ReportQueryKit.words("er.status"));
        column("filledAt", "Filled At", ReportQueryKit.timestamp("er.filled_at"));
        group("Form", "documentType", "Document Type", "dt.name");
        group("Form", "department", "Department", "dep.name");
        group("Form", "businessUnit", "Business Unit", "bu.name");
        group("Form", "sourceCopy", "Source Controlled Copy", "cc.controlled_copy_number");
        group("Form", "recallBatch", "Recall Batch", "rb.batch_number");
        group("People", "filledBy", "Filled By", ReportQueryKit.person("er.filled_by_user_id"));
        group("People", "approvedBy", "Approved By", ReportQueryKit.person("er.approved_by_user_id"));
        group("People", "rejectedBy", "Rejected By", ReportQueryKit.person("er.rejected_by_user_id"));
        group("Dates", "rejectedAt", "Rejected At", ReportQueryKit.timestamp("er.rejected_at"));
        group("Dates", "createdAt", "Created At", ReportQueryKit.timestamp("er.created_at"));
        group("Reasons", "rejectedReason", "Reason for Rejection", "er.rejected_reason");
        dateColumn("filledAt"); dateColumn("rejectedAt"); dateColumn("createdAt");
        search("Search executed records", "er.record_number", "d.document_number", "d.document_name");
        lookup("status", "Status", "er.status");
        lookup("captureMethod", "Captured By", "er.capture_method");
        lookup("department", "Department", "dep.id");
        range("filled", "Filled", "filledAt", ReportQueryKit.day("er.filled_at"));
    }

    public String code() { return "EXECUTED_RECORDS"; }
    public String name() { return "Executed Records"; }
    public String description() { return "Filled-in forms kept as records: the form, how it was captured, who filled and approved it, and rejections."; }
    public List<String> usePermissions() { return List.of("documents.form.view_executed_records"); }
    public String identityColumn() { return "er.id"; }
    public String defaultSort() { return "filledAt"; }
    public List<String> requiredFields() { return List.of("recordNumber", "formNumber", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        String grants = ReportQueryKit.grants(actor, scopes, "bu.name", "dep.name", "(er.filled_by_user_id=? or er.approved_by_user_id=?)",
                () -> List.of(actor.getId(), actor.getId()), args);
        StringBuilder sql = new StringBuilder("""
                from executed_records er join documents d on d.id=er.form_document_id left join document_revisions fr on fr.id=er.form_revision_id
                left join departments dep on dep.id=d.department_id left join business_units bu on bu.id=d.business_unit_id
                left join document_types dt on dt.id=d.document_type_id left join controlled_copies cc on cc.id=er.source_controlled_copy_id
                left join controlled_copy_recall_batches rb on rb.id=er.recall_batch_id where (
                """).append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
