package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Training Impact Assessments" (REPORT-PHASE2-2026-12-06, owner ticked B3d): the assessments of the impact of a document change on training (Document Impact Assessment): the activity and document,
 * the outcome, the department, who assessed and when. A person needs training.matrix.view; the department scope is the department of the assessment, and a person who may not see every department sees their own.
 */
@Component
public class TrainingImpactAssessmentReportMetadataProvider extends ReportSourceBase {
    private final TrainingAccess access;

    public TrainingImpactAssessmentReportMetadataProvider(TrainingAccess access) {
        this.access = access;
        column("trainingNumber", "Training Number", "a.training_number");
        column("documentNumber", "Document Number", "a.document_number");
        column("revision", "Revision", "a.revision_number");
        column("outcome", "Outcome", ReportQueryKit.words("ia.outcome"));
        column("department", "Department", "dep.name");
        column("assessedAt", "Assessed At", ReportQueryKit.timestamp("ia.assessed_at"));
        group("Document", "documentName", "Document Name", "a.document_name");
        group("Assessment", "assessedBy", "Assessed By", ReportQueryKit.person("ia.assessed_by"));
        group("Assessment", "signed", "Electronic Signature", ReportQueryKit.yesNo("ia.signature_id is not null"));
        group("Reasons", "reason", "Reason", "ia.reason");
        dateColumn("assessedAt");
        search("Search assessments", "a.training_number", "a.document_number", "a.document_name");
        lookup("outcome", "Outcome", "ia.outcome");
        lookup("department", "Department", "dep.id");
        range("assessed", "Assessed", "assessedAt", ReportQueryKit.day("ia.assessed_at"));
    }

    public String code() { return "TRAINING_IMPACT_ASSESSMENTS"; }
    public String name() { return "Training Impact Assessments"; }
    public String category() { return TRAINING_MANAGEMENT; }
    public String description() { return "Assessments of the impact of a document change on training: document, outcome, department, who assessed and when."; }
    public List<String> usePermissions() { return List.of("training.matrix.view"); }
    public List<String> allowedScopes() { return List.of("DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "ia.id"; }
    public String defaultSort() { return "assessedAt"; }
    public List<String> requiredFields() { return List.of("trainingNumber", "documentNumber", "outcome"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "dep.name");
        String grants = ReportQueryKit.grantsOf(actor, scopes, access.allDepartments(actor) ? ReportQueryKit.EVERYTHING : own, own,
                new ReportQueryKit.Cond("false", List.of()), args);
        StringBuilder sql = new StringBuilder("""
                from training_impact_assessments ia join training_activities a on a.id=ia.activity_id left join departments dep on dep.id=ia.department_id where (
                """).append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
