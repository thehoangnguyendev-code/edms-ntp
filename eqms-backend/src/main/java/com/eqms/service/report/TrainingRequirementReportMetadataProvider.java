package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Training Requirements" (REPORT-PHASE2-2026-12-06, owner ticked B3c): the yearly training requirement requests (the training programme): the year, the department or the whole plant, the status, the
 * due date and who prepared, reviewed and approved each. A person needs training.requirement.view; the department scope is the department of the request, and a person who may not see every department sees
 * their own (a plant-wide request is shown only to a person who may see every department).
 */
@Component
public class TrainingRequirementReportMetadataProvider extends ReportSourceBase {
    private final TrainingAccess access;

    public TrainingRequirementReportMetadataProvider(TrainingAccess access) {
        this.access = access;
        column("requestNumber", "Request Number", "q.request_no");
        column("year", "Year", "q.year");
        column("kind", "Kind", ReportQueryKit.words("q.kind"));
        column("department", "Department", "case when q.plant_wide then 'Plant-wide' else dep.name end");
        column("status", "Status", ReportQueryKit.words("q.status"));
        column("dueBy", "Due By", ReportQueryKit.dateText("q.due_by"));
        group("Programme", "lines", "Number of Planned Topics", "(select count(*) from training_requirement_lines l where l.requirement_id=q.id)");
        group("Programme", "reviewCompletedOn", "Review Completed On", ReportQueryKit.dateText("q.review_completed_on"));
        group("People", "preparedBy", "Prepared By", ReportQueryKit.person("q.prepared_by"));
        group("People", "reviewedBy", "Reviewed By", ReportQueryKit.person("q.reviewed_by"));
        group("People", "approvedBy", "Approved By", ReportQueryKit.person("q.approved_by"));
        group("Dates", "preparedAt", "Prepared At", ReportQueryKit.timestamp("q.prepared_at"));
        group("Dates", "reviewedAt", "Reviewed At", ReportQueryKit.timestamp("q.reviewed_at"));
        group("Dates", "approvedAt", "Approved At", ReportQueryKit.timestamp("q.approved_at"));
        group("Dates", "createdAt", "Created At", ReportQueryKit.timestamp("q.created_at"));
        group("Reasons", "rejectReason", "Reason for the Return", "q.reject_reason");
        dateColumn("dueBy"); dateColumn("reviewCompletedOn"); dateColumn("preparedAt"); dateColumn("reviewedAt"); dateColumn("approvedAt"); dateColumn("createdAt");
        search("Search requirements", "q.request_no", "dep.name");
        lookup("status", "Status", "q.status");
        lookup("kind", "Kind", "q.kind");
        lookup("department", "Department", "dep.id");
        range("due", "Due", "dueBy", "q.due_by");
    }

    public String code() { return "TRAINING_REQUIREMENTS"; }
    public String name() { return "Training Requirements"; }
    public String category() { return TRAINING_MANAGEMENT; }
    public String description() { return "Yearly training requirement requests: year, department, status, due date and who prepared, reviewed and approved them."; }
    public List<String> usePermissions() { return List.of("training.requirement.view"); }
    public List<String> allowedScopes() { return List.of("DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "q.id"; }
    public String defaultSort() { return "year"; }
    public List<String> requiredFields() { return List.of("requestNumber", "year", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "dep.name");
        String grants = ReportQueryKit.grantsOf(actor, scopes, access.allDepartments(actor) ? ReportQueryKit.EVERYTHING : own, own,
                new ReportQueryKit.Cond("false", List.of()), args);
        StringBuilder sql = new StringBuilder("from training_requirements q left join departments dep on dep.id=q.department_id where (").append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
