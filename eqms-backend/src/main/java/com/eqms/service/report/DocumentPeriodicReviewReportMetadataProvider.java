package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Periodic Reviews" (REPORT-PHASE2-2026-12-06, owner ticked B2b): the periodic reviews of controlled documents that were recorded: the date, the outcome, the person and the date of the next
 * review. The Document Register shows only the next review date; this type is the history. The scope of the template and what the Document Control list shows the person decide which documents are listed,
 * as for the Document Register.
 */
@Component
public class DocumentPeriodicReviewReportMetadataProvider extends ReportSourceBase {
    private final DocumentReportVisibility visibility;

    public DocumentPeriodicReviewReportMetadataProvider(DocumentReportVisibility visibility) {
        this.visibility = visibility;
        column("documentNumber", "Document Number", "d.document_number");
        column("documentName", "Document Name", "d.document_name");
        column("reviewedOn", "Reviewed On", ReportQueryKit.dateText("pr.reviewed_on"));
        column("outcome", "Outcome", ReportQueryKit.words("pr.outcome"));
        column("reviewedBy", "Reviewed By", ReportQueryKit.person("pr.recorded_by"));
        column("nextReviewDate", "Next Review Date", ReportQueryKit.dateText("pr.new_review_date"));
        group("Document", "documentType", "Document Type", "dt.name");
        group("Document", "department", "Department", "dep.name");
        group("Document", "businessUnit", "Business Unit", "bu.name");
        group("Review", "previousReviewDate", "Previous Review Date", ReportQueryKit.dateText("pr.previous_review_date"));
        group("Review", "signed", "Electronic Signature", ReportQueryKit.yesNo("pr.signature_id is not null"));
        group("Review", "recordedAt", "Recorded At", ReportQueryKit.timestamp("pr.recorded_at"));
        group("Comment", "comment", "Comment", "pr.comment");
        dateColumn("reviewedOn"); dateColumn("nextReviewDate"); dateColumn("previousReviewDate"); dateColumn("recordedAt");
        search("Search periodic reviews", "d.document_number", "d.document_name");
        lookup("outcome", "Outcome", "pr.outcome");
        lookup("department", "Department", "dep.id");
        lookup("documentType", "Document Type", "dt.id");
        range("reviewed", "Reviewed", "reviewedOn", "pr.reviewed_on");
    }

    public String code() { return "DOCUMENT_PERIODIC_REVIEWS"; }
    public String name() { return "Periodic Reviews"; }
    public String description() { return "The periodic reviews of controlled documents that were recorded: date, outcome, person and the next review date."; }
    public String identityColumn() { return "pr.id"; }
    public String defaultSort() { return "reviewedOn"; }
    public List<String> requiredFields() { return List.of("documentNumber", "reviewedOn", "outcome"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        String grants = ReportQueryKit.grants(actor, scopes, "bu.name", "dep.name", """
                (d.author_user_id=? or exists(select 1 from document_workflow_participants p where p.document_id=d.id and p.user_id=?)
                or exists(select 1 from revision_workflow_participants p join document_revisions rev on rev.id=p.revision_id where rev.document_id=d.id and p.user_id=?))
                """, () -> List.of(actor.getId(), actor.getId(), actor.getId()), args);
        StringBuilder sql = new StringBuilder("""
                from document_periodic_reviews pr join documents d on d.id=pr.document_id
                left join departments dep on dep.id=d.department_id left join business_units bu on bu.id=d.business_unit_id
                left join document_types dt on dt.id=d.document_type_id where (
                """).append(grants).append(")");
        ReportQueryKit.and(sql, args, visibility.documents(actor, "d"));
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
