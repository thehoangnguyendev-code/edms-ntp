package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Training Work Suspensions" (REPORT-PHASE2-2026-12-06, owner ticked B3b): the people kept from work because they did not pass the training: who, for which activity and topic, when it was raised,
 * when and on what basis it was cleared. A person needs training.compliance.view; the department scope is the department of the person suspended, and a person who may not see every department sees their own.
 */
@Component
public class TrainingWorkSuspensionReportMetadataProvider extends ReportSourceBase {
    private final TrainingAccess access;

    public TrainingWorkSuspensionReportMetadataProvider(TrainingAccess access) {
        this.access = access;
        column("employeeCode", "Employee Code", "pu.employee_code");
        column("person", "Person", "pu.full_name");
        column("trainingNumber", "Training Number", "a.training_number");
        column("topic", "Training Topic", "coalesce(s.topic_text, training_activity_topics(a.id))");
        column("status", "Status", ReportQueryKit.words("s.status"));
        column("raisedAt", "Raised At", ReportQueryKit.timestamp("s.raised_at"));
        column("clearedAt", "Cleared At", ReportQueryKit.timestamp("s.cleared_at"));
        group("Person", "department", "Department", "pu.department");
        group("Person", "position", "Position", "pu.position");
        group("Suspension", "percent", "Score (%)", "round(s.percent, 1)");
        group("Suspension", "daysSuspended", "Days Suspended", "(coalesce(s.cleared_at, now())::date - s.raised_at::date)");
        group("Suspension", "clearBasis", "Cleared On the Basis Of", ReportQueryKit.words("s.clear_basis"));
        group("People", "raisedBy", "Raised By", ReportQueryKit.person("s.raised_by"));
        group("People", "clearedBy", "Cleared By", ReportQueryKit.person("s.cleared_by"));
        group("Reasons", "clearReason", "Reason for Clearing", "s.clear_reason");
        dateColumn("raisedAt"); dateColumn("clearedAt");
        search("Search suspensions", "pu.employee_code", "pu.full_name", "a.training_number");
        lookup("status", "Status", "s.status");
        lookup("department", "Department", "pu.department");
        range("raised", "Raised", "raisedAt", ReportQueryKit.day("s.raised_at"));
    }

    public String code() { return "TRAINING_WORK_SUSPENSIONS"; }
    public String name() { return "Training Work Suspensions"; }
    public String category() { return TRAINING_MANAGEMENT; }
    public String description() { return "People kept from work for not passing a training: activity, topic, when raised and when and why cleared."; }
    public List<String> usePermissions() { return List.of("training.compliance.view"); }
    public List<String> allowedScopes() { return List.of("PERSONAL", "DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "s.id"; }
    public String defaultSort() { return "raisedAt"; }
    public List<String> requiredFields() { return List.of("person", "status", "raisedAt"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "pu.department");
        String grants = ReportQueryKit.grantsOf(actor, scopes, access.allDepartments(actor) ? ReportQueryKit.EVERYTHING : own, own,
                new ReportQueryKit.Cond("s.person_user_id=?", List.of(actor.getId())), args);
        StringBuilder sql = new StringBuilder("""
                from training_work_suspensions s left join app_users pu on pu.id=s.person_user_id left join training_activities a on a.id=s.activity_id where (
                """).append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
