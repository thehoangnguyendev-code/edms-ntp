package com.eqms.service.report;

import com.eqms.entity.UserAccount;
import com.eqms.service.training.TrainingAccess;
import org.springframework.stereotype.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Report Type "Training Test Results" (REPORT-PHASE2-2026-12-06, owner ticked B3a): the attempts at the tests of training activities: who took which test, when, the score and the percentage. A person needs
 * training.assessment.view; the department scope is the department of the participant, as for Training Participants, and a person who may not see every department sees their own. The answers given are
 * never a column.
 */
@Component
public class TrainingTestResultReportMetadataProvider extends ReportSourceBase {
    private final TrainingAccess access;

    public TrainingTestResultReportMetadataProvider(TrainingAccess access) {
        this.access = access;
        column("trainingNumber", "Training Number", "a.training_number");
        column("topic", "Training Topic", "training_activity_topics(a.id)");
        column("employeeCode", "Employee Code", "p.employee_code");
        column("participant", "Participant", "coalesce(p.full_name, p.external_name)");
        column("attempt", "Attempt", "e.attempt_no");
        column("percent", "Score (%)", "round(e.percent, 1)");
        column("status", "Attempt Status", ReportQueryKit.words("e.status"));
        column("submittedAt", "Submitted At", ReportQueryKit.timestamp("e.submitted_at"));
        group("Test", "assessment", "Test", "ad.name");
        group("Test", "scoreObtained", "Score Obtained", "e.score_obtained");
        group("Test", "scoreMax", "Highest Possible Score", "e.score_max");
        group("Participant", "department", "Department", "p.department");
        group("Participant", "position", "Position", "p.position");
        group("Participant", "organizer", "Organizing Department", "dep.name");
        group("Dates", "startedAt", "Started At", ReportQueryKit.timestamp("e.started_at"));
        group("Dates", "dueAt", "Due At", ReportQueryKit.timestamp("e.due_at"));
        dateColumn("submittedAt"); dateColumn("startedAt"); dateColumn("dueAt");
        search("Search test results", "a.training_number", "p.employee_code", "coalesce(p.full_name, p.external_name)", "training_activity_topics(a.id)");
        lookup("status", "Attempt Status", "e.status");
        lookup("department", "Department", "p.department");
        range("submitted", "Submitted", "submittedAt", ReportQueryKit.day("e.submitted_at"));
    }

    public String code() { return "TRAINING_TEST_RESULTS"; }
    public String name() { return "Training Test Results"; }
    public String category() { return TRAINING_MANAGEMENT; }
    public String description() { return "Attempts at the tests of training activities: who, which test, when, the score and the percentage."; }
    public List<String> usePermissions() { return List.of("training.assessment.view"); }
    public List<String> allowedScopes() { return List.of("PERSONAL", "DEPARTMENT", "SYSTEM"); }
    public String identityColumn() { return "e.id"; }
    public String defaultSort() { return "submittedAt"; }
    public List<String> requiredFields() { return List.of("trainingNumber", "participant", "percent"); }

    public Query query(UserAccount actor, List<String> scopes, Map<String, Object> filters) {
        check(filters);
        List<Object> args = new ArrayList<>();
        var own = ReportQueryKit.ownDepartment(actor, "dep.name", "p.department");
        String grants = ReportQueryKit.grantsOf(actor, scopes, access.allDepartments(actor) ? ReportQueryKit.EVERYTHING : own, own,
                new ReportQueryKit.Cond("p.person_user_id=?", List.of(actor.getId())), args);
        StringBuilder sql = new StringBuilder("""
                from training_exam_attempts e join training_participants p on p.id=e.participant_id join training_activities a on a.id=p.activity_id
                left join departments dep on dep.id=a.organizer_department_id left join training_assessment_defs ad on ad.id=e.assessment_id where (
                """).append(grants).append(")");
        apply(sql, args, filters);
        return new Query(sql.toString(), args);
    }
}
