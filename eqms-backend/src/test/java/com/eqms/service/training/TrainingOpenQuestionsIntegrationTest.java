package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.ElectronicSignatureService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** TRAINING-OPEN-QUESTIONS-2026-12-16: the decisions of the owner on the open questions of the Training end-to-end test. */
@SpringBootTest
@Transactional
class TrainingOpenQuestionsIntegrationTest {

    @Autowired private TrainingApprovalService approvals;
    @Autowired private TrainingComplianceService compliance;
    @Autowired private TrainingDocumentIntegrationService integration;
    @Autowired private TrainingReminderScheduler scheduler;
    @Autowired private TrainingActivityService activities;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private jakarta.persistence.EntityManager entityManager;

    @MockitoBean private TrainingNotifier notifier;
    @MockitoBean private ElectronicSignatureService signatures;

    private TrainingFlowFixture fixture;
    private UUID department;
    private UserAccount organizer;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        organizer = fixture.user(department, "training.activity.organize", "training.activity.conduct", "training.compliance.view");
        ElectronicSignature signature = mock(ElectronicSignature.class);
        when(signature.getId()).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any())).thenReturn(signature);
    }

    private void status(UserAccount person, String status) {
        jdbc.update("update app_users set status = ? where id = ?", status, person.getId());
    }

    // ------------------------------------------------------------------ APD.0014: the box "Head of QA"

    @Test
    void onlyWhoHoldsThePermissionOfTheHeadOfQaMayApproveAPersonalTrainingRecord() {
        UserAccount exporter = fixture.user(department, "training.record.export");
        UserAccount headOfQa = fixture.user(department, "training.record.approve");
        TrainingApprovalService.Step step = approvals.step("RECORD_EXPORT_APPROVE");

        assertThat(approvals.eligible(exporter, step, department, Set.of())).isFalse();
        assertThat(approvals.eligible(headOfQa, step, department, Set.of())).isTrue();
        assertThat(jdbc.queryForList("select required_permission_code from workflow_action_policies where object_type in ('TRAINING_RECORD_EXPORT','TRAINING_RECORD_EXPORT_BATCH') and action_code in ('APPROVE','REJECT')", String.class))
                .hasSize(4).containsOnly("training.record.approve");
        // it is in the profile of the Head of QA, which the software assigns to nobody
        assertThat(jdbc.queryForList("select r.code from roles r join access_profile_permission_sets a on a.access_profile_id = r.id join permission_set_items i on i.permission_set_id = a.permission_set_id "
                + "join permissions p on p.id = i.permission_id where p.code = 'training.record.approve' and r.code not like 'AP\\_T%'", String.class)).containsExactly("AP_HEAD_OF_QA_SIGNATURE");
        assertThat(jdbc.queryForObject("select count(*) from user_access_profiles u join roles r on r.id = u.access_profile_id where r.code = 'AP_HEAD_OF_QA_SIGNATURE'", Integer.class)).isZero();
    }

    // ------------------------------------------------------------------ Q1: a Suspended person is on the list of missing training

    @Test
    void aSuspendedPersonIsOnTheListOfMissingTrainingAndMarked() {
        UUID position = fixture.position(department, false);
        UserAccount away = fixture.user(department), left = fixture.user(department);
        for (UserAccount person : List.of(away, left)) jdbc.update("insert into training_person_positions(id, person_user_id, position_id, valid_from) values (?,?,?,current_date)", UUID.randomUUID(), person.getId(), position);
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID(), row = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, code, department_id, scope) values (?,?,?,'DEPARTMENT')", matrix, "TM-" + row.toString().substring(0, 8), department);
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status, effective_at) values (?,?,1,'EFFECTIVE',now())", version, matrix);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_group, topic_text, annual_required, all_employees, row_no) values (?,?,'DEPARTMENT_GENERAL','Cleaning',false,true,1)", row, version);
        status(away, "Suspended");
        status(left, "Terminated");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> data = (List<Map<String, Object>>) compliance.coverage(organizer, department, "MISSING", false, null, "fullName", "asc", 1, 100).get("data");

        assertThat(data).filteredOn(r -> away.getId().equals(r.get("pid"))).hasSize(1).first().satisfies(r -> assertThat(r.get("suspended")).isEqualTo(true));
        assertThat(data).noneMatch(r -> left.getId().equals(r.get("pid")));
    }

    // ------------------------------------------------------------------ Q3: the drafter is proposed when the department has no head

    @Test
    void theDrafterOfTheDocumentIsProposedAsTrainerWhenTheDepartmentHasNoHead() {
        UserAccount drafter = fixture.user(department);
        UUID document = UUID.randomUUID(), type = UUID.randomUUID(), unit = UUID.randomUUID();
        String tag = document.toString().substring(0, 8);
        jdbc.update("insert into business_units(id, code, name, is_active, created_at, updated_at) values (?,?,?,true,now(),now())", unit, "B" + tag, "Unit " + tag);
        jdbc.update("insert into document_types select (jsonb_populate_record(null::document_types, to_jsonb(t) || jsonb_build_object('id', ?::text, 'code', ?::text, 'name', ?::text, 'short_code', ?::text))).* from document_types t limit 1",
                type.toString(), "Y" + tag, "Type " + tag, "Y" + tag);
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at) "
                + "values (?,?,?,'1.0','ACTIVE',?,?,?,?,?,now(),now())", document, "SOP-" + tag, "Test SOP", type, unit, department, drafter.getId(), drafter.getId());
        Map<String, Object> activity = Map.of("kind_reason", "NEW_SOP", "organizer_department_id", department, "document_id", document);

        Object proposed = ReflectionTestUtils.invokeMethod(integration, "proposedTrainer", activity, Map.of("department_id", department));

        assertThat(proposed).isEqualTo(drafter.getId());
    }

    // ------------------------------------------------------------------ Q4: who is told that the 10 days have passed

    private Map<String, Object> activity(String status, UserAccount trainer) {
        UUID id = UUID.randomUUID(), session = UUID.randomUUID();
        String tag = id.toString().substring(0, 8);
        jdbc.update("insert into training_activities(id,training_number,base_number,organizer_department_id,year,serial,kind,kind_reason,status,list_prepared_by) values(?,?,?,?,?,?,'UNPLANNED','SOP_VERSION',?,?)",
                id, "TRN/T/26-" + tag, "TRN/T/26-" + tag, department, 2026, 1, status, organizer.getId());
        jdbc.update("insert into training_sessions(id, activity_id, session_no, method, assessment_method, trainer_user_id, created_by) values (?,?,1,'CLASSROOM','SELF_READING_CONFIRMATION',?,?)",
                session, id, trainer.getId(), organizer.getId());
        for (String item : TrainingPreparationService.ITEMS) {
            jdbc.update("insert into training_session_preparation(session_id, item_code, status) values (?,?,'DONE')", session, item);
        }
        return Map.of("id", id, "sessionId", session);
    }

    @Test
    void theNoticeOfTheTenDaysGoesToTheTrainerTheHeadOfTheOrganizerAndQa() {
        UserAccount trainer = fixture.user(department), head = fixture.user(department), qa = fixture.user(department, "training.attendance.receive");
        UserAccount completer = fixture.user(department, "documents.training.complete");
        jdbc.update("update departments set department_head_id = ? where id = ?", head.getId(), department);

        List<UserAccount> told = scheduler.termPassedRecipients((UUID) activity("IN_PROGRESS", trainer).get("id"));

        assertThat(told).extracting(UserAccount::getId).contains(trainer.getId(), head.getId(), qa.getId()).doesNotContain(completer.getId()).doesNotHaveDuplicates();
    }

    // ------------------------------------------------------------------ Q6: the trainer is not active any more after the notice

    private int version(Object id) {
        return jdbc.queryForObject("select version from training_activities where id = ?", Integer.class, id);
    }

    @Test
    void startTrainingAsksWhyWhenTheTrainerIsNotActiveAndKeepsTheReason() {
        UserAccount trainer = fixture.user(department);
        Object id = activity("NOTIFIED", trainer).get("id");
        status(trainer, "Suspended");

        assertThatThrownBy(() -> activities.startTraining(organizer, (UUID) id, new TrainingActivityService.CommandRequest(version(id), null, "token", null)))
                .hasMessageContaining("TRAINING_REASON_REQUIRED");

        activities.startTraining(organizer, (UUID) id, new TrainingActivityService.CommandRequest(version(id), "A colleague reads the slides", "token", null));
        assertThat(jdbc.queryForObject("select status from training_activities where id = ?", String.class, id)).isEqualTo("IN_PROGRESS");
        entityManager.flush();
        assertThat(jdbc.queryForList("select row_to_json(a)::text from audit_logs a where a.entity_id = ?", String.class, id)).anyMatch(row -> row.contains("trainer account not active") && row.contains("A colleague reads the slides"));
    }

    @Test
    void theTrainerOfANotifiedSessionIsChangedWithAReason() {
        UserAccount trainer = fixture.user(department), next = fixture.user(department, "training.activity.conduct");
        Map<String, Object> made = activity("NOTIFIED", trainer);
        // the new trainer meets SOP.0003 5.1: trained in GMP (a session without a topic asks nothing else)
        jdbc.update("insert into training_records(id, person_user_id, activity_id, training_number, topic_text, completed_on, method, result, employee_code, full_name, content_sha256) values (?,?,?,'TRN/T/GMP','GMP overview',current_date,'CLASSROOM','PASSED',?,?,'x')",
                UUID.randomUUID(), next.getId(), made.get("id"), next.getEmployeeCode(), next.getFullName());
        UUID session = (UUID) made.get("sessionId");

        assertThatThrownBy(() -> activities.changeTrainer(organizer, session, new TrainingActivityService.ChangeTrainerRequest(next.getId(), null, " ")))
                .hasMessageContaining("TRAINING_REASON_REQUIRED");
        activities.changeTrainer(organizer, session, new TrainingActivityService.ChangeTrainerRequest(next.getId(), null, "Account suspended"));

        assertThat(jdbc.queryForObject("select trainer_user_id from training_sessions where id = ?", UUID.class, session)).isEqualTo(next.getId());
        assertThat(jdbc.queryForObject("select status from training_activities where id = ?", String.class, made.get("id"))).isEqualTo("NOTIFIED");
    }
}
