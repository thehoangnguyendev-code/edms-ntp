package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Revision Workflow Steps" (REPORT-PHASE2-2026-12-06, owner ticked B2a): one row for each step in the life of a revision (submitted, reviewed, returned, approved, published, ...): who did it, when,
 * from which status to which. It answers "who reviewed and approved this revision and how long did it take". The scope of the template and what the Document Control list shows the person decide which
 * revisions are listed, exactly as for the Document Revisions type. Never a column: the file of the revision, or anything of the signed content.
 */
@Component
public class RevisionWorkflowStepReportMetadataProvider extends ReportSourceBase {
    private final DocumentReportVisibility visibility;

    public RevisionWorkflowStepReportMetadataProvider(DocumentReportVisibility visibility) {
        this.visibility = visibility;
        column("documentNumber", "Document Number", "r.document_number");
        column("documentName", "Document Name", "r.document_name");
        column("revisionNumber", "Revision", "r.revision_number");
        column("action", "Step", ReportQueryKit.words("h.action_type"));
        column("fromStatus", "From Status", "coalesce(fs.label, h.from_status)");
        column("toStatus", "To Status", "coalesce(ts.label, h.to_status)");
        column("actedAt", "Done At", ReportQueryKit.timestamp("h.created_at"));
        column("actedBy", "Done By", ReportQueryKit.person("h.acted_by_user_id"));
        group("Document", "documentType", "Document Type", "dt.name");
        group("Document", "department", "Department", "dep.name");
        group("Document", "businessUnit", "Business Unit", "bu.name");
        group("Time", "returnedCount", "Times the Revision Was Returned",
                "(select count(*) from revision_workflow_history x where x.revision_id=h.revision_id and x.action_type='REVIEW_REJECT')");
        group("Time", "hoursSincePreviousStep", "Hours Since the Previous Step",
                "round(extract(epoch from (h.created_at - (select max(x.created_at) from revision_workflow_history x where x.revision_id=h.revision_id and x.created_at < h.created_at))) / 3600.0, 1)");
        group("Comment", "comment", "Comment", "h.comment");
        dateColumn("actedAt");
        search("Search revision steps", "r.document_number", "r.document_name", "r.revision_number");
        lookup("action", "Step", "h.action_type");
        lookup("department", "Department", "dep.id");
        lookup("documentType", "Document Type", "dt.id");
        range("acted", "Done", "actedAt", ReportQueryKit.day("h.created_at"));
    }

    public String code() { return "REVISION_WORKFLOW_STEPS"; }
    public String name() { return "Revision Workflow Steps"; }
    public String description() { return "Every step in the life of a revision (submitted, reviewed, returned, approved, published...) with who did it, when and the time between steps."; }
    public String identityColumn() { return "h.id"; }
    public String defaultSort() { return "actedAt"; }
    public List<String> requiredFields() { return List.of("documentNumber", "revisionNumber", "action", "actedAt"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        String grants = ReportQueryKit.grants(actor, scopes, "bu.name", "dep.name", """
                (r.author_user_id=? or exists(select 1 from revision_workflow_participants p where p.revision_id=r.id and p.user_id=?)
                or exists(select 1 from document_workflow_participants p where p.document_id=r.document_id and p.user_id=?))
                """, () -> List.of(actor.getId(), actor.getId(), actor.getId()), args);
        StringBuilder sql = new StringBuilder("""
                from revision_workflow_history h join document_revisions r on r.id=h.revision_id
                left join departments dep on dep.id=r.department_id left join business_units bu on bu.id=r.business_unit_id
                left join document_types dt on dt.id=r.document_type_id
                left join revision_statuses fs on fs.code=h.from_status left join revision_statuses ts on ts.code=h.to_status where (
                """).append(grants).append(")");
        ReportQueryKit.and(sql, args, visibility.revisions(actor, "r"));
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
