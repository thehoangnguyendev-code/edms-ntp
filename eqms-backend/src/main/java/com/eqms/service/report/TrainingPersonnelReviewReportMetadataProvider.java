package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Training Personnel Reviews" (REPORT-PHASE2-2026-12-06, owner ticked B3e): the reviews of a person's training when they join, change department or location, or return from a long absence (Training
 * Reviews): the kind, the person, the dates, the departments, the state and who closed it. A person needs training.job_assignment.view; the department scope is the department of the person, and a person who may not
 * see every department sees their own. The free note and the reason for cancelling are fields of their own group.
 */
@Component
public class TrainingPersonnelReviewReportMetadataProvider extends ReportSourceBase {
    private final TrainingAccess access;

    public TrainingPersonnelReviewReportMetadataProvider(TrainingAccess access) {
        this.access = access;
        column("reviewNumber", "Review Number", "pr.review_no");
        column("kind", "Review Kind", ReportQueryKit.words("pr.kind"));
        column("employeeCode", "Employee Code", "pu.employee_code");
        column("person", "Person", "pu.full_name");
        column("status", "Status", ReportQueryKit.words("pr.status"));
        column("eventDate", "Event Date", ReportQueryKit.dateText("pr.event_date"));
        group("Person", "department", "Department", "pu.department");
        group("Person", "position", "Position", "pu.position");
        group("Dates", "absenceFrom", "Absence From", ReportQueryKit.dateText("pr.absence_from"));
        group("Dates", "absenceTo", "Absence To", ReportQueryKit.dateText("pr.absence_to"));
        group("Dates", "createdAt", "Created At", ReportQueryKit.timestamp("pr.created_at"));
        group("Dates", "closedAt", "Closed At", ReportQueryKit.timestamp("pr.closed_at"));
        group("Transfer", "departmentFrom", "Department From", "pr.department_from");
        group("Transfer", "departmentTo", "Department To", "pr.department_to");
        group("People", "createdBy", "Created By", ReportQueryKit.person("pr.created_by"));
        group("People", "closedBy", "Closed By", ReportQueryKit.person("pr.closed_by"));
        group("People", "assignee", "Assigned To", ReportQueryKit.person("pr.assignee_user_id"));
        group("Reasons", "note", "Note", "pr.note");
        group("Reasons", "cancelReason", "Reason for Cancelling", "pr.cancel_reason");
        dateColumn("eventDate"); dateColumn("absenceFrom"); dateColumn("absenceTo"); dateColumn("createdAt"); dateColumn("closedAt");
        search("Search personnel reviews", "pr.review_no", "pu.employee_code", "pu.full_name");
        lookup("kind", "Review Kind", "pr.kind");
        lookup("status", "Status", "pr.status");
        lookup("department", "Department", "pu.department");
        range("event", "Event", "eventDate", "pr.event_date");
    }

    public String code() { return "TRAINING_PERSONNEL_REVIEWS"; }
    public String name() { return "Training Personnel Reviews"; }
    public String category() { return TRAINING_MANAGEMENT; }
    public String description() { return "Reviews of a person's training when they join, move or return from a long absence: kind, person, dates, state and who closed it."; }
    public List<String> usePermissions() { return List.of("training.job_assignment.view"); }
    public List<String> allowedScopes() { return List.of("DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "pr.id"; }
    public String defaultSort() { return "eventDate"; }
    public List<String> requiredFields() { return List.of("reviewNumber", "kind", "person", "status"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "pu.department");
        String grants = ReportQueryKit.grantsOf(actor, scopes, access.allDepartments(actor) ? ReportQueryKit.EVERYTHING : own, own,
                new ReportQueryKit.Cond("false", List.of()), args);
        StringBuilder sql = new StringBuilder("from training_personnel_reviews pr left join app_users pu on pu.id=pr.person_user_id where (").append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
