package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionSetService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** TRAINING-OWNER-CHOICES-2026-12-15: Q1 (conflict pairs), Q3 (month move), Q5 (retraining notice), Q6 (list against the matrix). Q4 is in TrainingTrainerServiceTest. */
@SpringBootTest
@Transactional
class TrainingOwnerChoicesIntegrationTest {

    @Autowired private TrainingReminderScheduler scheduler;
    @Autowired private TrainingSuspensionService suspensions;
    @Autowired private TrainingActivityService activities;
    @Autowired private PermissionSetService permissionSets;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private TrainingNotifier notifier;

    private TrainingFlowFixture fixture;
    private UUID department;
    private UserAccount organizer;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        organizer = fixture.user(department, "training.activity.organize");
    }

    // ------------------------------------------------------------------ Q1: blocking conflict pairs

    private String severity(String a, String b) {
        return jdbc.queryForList("select severity from sod_constraints where active and ((permission_code_a = ? and permission_code_b = ?) or (permission_code_a = ? and permission_code_b = ?))",
                String.class, a, b, b, a).stream().findFirst().orElse(null);
    }

    @Test
    void writingAndApprovingTheQuestionBankAreBlockedAndTheTwoEarlierDecisionsStand() {
        assertThat(severity("training.assessment.manage", "training.assessment.approve")).isEqualTo("BLOCK");
        // owner 13/12: the requirement record itself keeps the persons apart; owner 09/12: recording and approving a result is a warning
        assertThat(severity("training.requirement.prepare", "training.requirement.approve")).isNull();
        assertThat(severity("training.assessment.record", "training.assessment.approve")).isEqualTo("WARN");
    }

    @Test
    void aPermissionSetThatHoldsBothSidesIsRefusedEvenWhenNobodyHoldsIt() {
        assertThatThrownBy(() -> permissionSets.createManagedSet("SoD test set " + UUID.randomUUID(), "test",
                List.of("training.assessment.manage", "training.assessment.approve"), organizer))
                .hasMessageContaining("Segregation of Duties");
    }

    // ------------------------------------------------------------------ Q3: a topic held in its month is not moved

    private UUID requirementLine(LocalDate month, Boolean... sessionsHeld) {
        UUID requirement = UUID.randomUUID(), line = UUID.randomUUID(), activity = UUID.randomUUID();
        jdbc.update("insert into training_requirements(id, request_no, year, kind, department_id, due_by, status) values (?,?,?,'ANNUAL',?,?,'EFFECTIVE')",
                requirement, "REQ-" + line.toString().substring(0, 8), month.getYear(), department, java.sql.Date.valueOf(month));
        jdbc.update("insert into training_requirement_lines(id, requirement_id, line_no, planned_month, topic_text) values (?,?,1,?,'Data integrity')", line, requirement, java.sql.Date.valueOf(month));
        if (sessionsHeld.length > 0) {
            activity(activity, "IN_PROGRESS");
            int no = 0;
            for (Boolean held : sessionsHeld) {
                jdbc.update("insert into training_sessions(id, activity_id, session_no, held_on) values (?,?,?,?)", UUID.randomUUID(), activity, ++no, held ? java.sql.Date.valueOf(month.plusDays(20)) : null);
            }
            jdbc.update("update training_requirement_lines set activity_id = ? where id = ?", activity, line);
        }
        return line;
    }

    private void activity(UUID id, String status) {
        String tag = id.toString().substring(0, 8);
        jdbc.update("insert into training_activities(id,training_number,base_number,organizer_department_id,year,serial,kind,kind_reason,status) values(?,?,?,?,?,?,'UNPLANNED','OTHER',?)",
                id, "TRN/T/26-" + tag, "TRN/T/26-" + tag, department, 2026, Math.abs(id.hashCode() % 900) + 1, status);
    }

    private boolean moved(UUID line) {
        return jdbc.queryForObject("select postponed_from is not null from training_requirement_lines where id = ?", Boolean.class, line);
    }

    @Test
    void onlyATopicThatWasNotHeldInItsMonthIsMovedToTheNextOne() {
        LocalDate month = LocalDate.of(2026, 11, 1);
        UUID held = requirementLine(month, true, true);
        UUID partly = requirementLine(month, true, false);
        UUID untouched = requirementLine(month);

        ReflectionTestUtils.invokeMethod(scheduler, "linesMovedToNextMonth", LocalDate.of(2026, 12, 1));

        assertThat(moved(held)).as("every session was held in November, QA has not confirmed yet").isFalse();
        assertThat(moved(partly)).isTrue();
        assertThat(moved(untouched)).isTrue();
    }

    // ------------------------------------------------------------------ Q5: told when a person fails after the allowed retraining

    private Map<String, Object> failedParticipant(UUID activity, UserAccount person, int failures) {
        UUID session = UUID.randomUUID(), participant = UUID.randomUUID();
        jdbc.update("insert into training_sessions(id, activity_id, session_no) values (?,?,1)", session, activity);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,'Data integrity')", UUID.randomUUID(), session);
        jdbc.update("insert into training_participants(id, activity_id, session_id, person_user_id, full_name) values (?,?,?,?,?)", participant, activity, session, person.getId(), person.getFullName());
        for (int i = 1; i <= failures; i++) {
            jdbc.update("insert into training_assessments(id, participant_id, attempt_no, method, score_obtained, score_max, percent, pass_percent_snapshot, result, assessed_by) values (?,?,?,'TEST',1,10,10,70,'FAILED',?)",
                    UUID.randomUUID(), participant, i, organizer.getId());
        }
        return jdbc.queryForMap("select * from training_participants where id = ?", participant);
    }

    private UserAccount traineeWithHead() {
        UserAccount head = fixture.user(department);
        jdbc.update("update departments set department_head_id = ? where id = ?", head.getId(), department);
        return fixture.user(department);
    }

    private void verifyLimitNotice(int times) {
        UUID head = jdbc.queryForObject("select department_head_id from departments where id = ?", UUID.class, department);
        verify(notifier, times == 0 ? never() : org.mockito.Mockito.times(times)).sendKeyed(eq("TRAINING_RETRAINING_LIMIT_PASSED"), argThat(u -> u.getId().equals(head)), any(), anyString(),
                anyString(), anyString(), any(), anyString(), any(), any(), any());
    }

    @Test
    void theHeadIsToldWhenAPersonStillFailsAfterTheAllowedRetrainings() {
        UUID activity = UUID.randomUUID();
        activity(activity, "IN_PROGRESS");
        UserAccount trainee = traineeWithHead();
        Map<String, Object> participant = failedParticipant(activity, trainee, 3);

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", activity), participant, BigDecimal.TEN);

        verifyLimitNotice(1);
    }

    @Test
    void nothingIsSaidWhileRetrainingsAreLeft() {
        UUID activity = UUID.randomUUID();
        activity(activity, "IN_PROGRESS");
        Map<String, Object> participant = failedParticipant(activity, traineeWithHead(), 2);

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", activity), participant, BigDecimal.TEN);

        verifyLimitNotice(0);
    }

    // ------------------------------------------------------------------ Q6: people the matrix asks for who are not on the list

    @Test
    void confirmingAListThatLeavesOutPeopleOfTheMatrixAsksForAReason() {
        UserAccount listed = fixture.user(department), left = fixture.user(department);
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID(), activity = UUID.randomUUID(), session = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, department, "TM-" + matrix.toString().substring(0, 8));
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,1,'DEPARTMENT_GENERAL','Data integrity',true)", UUID.randomUUID(), version);
        activity(activity, "PLANNED");
        jdbc.update("insert into training_sessions(id, activity_id, session_no) values (?,?,1)", session, activity);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,'Data integrity')", UUID.randomUUID(), session);
        jdbc.update("insert into training_participants(id, activity_id, session_id, person_user_id, full_name) values (?,?,?,?,?)", UUID.randomUUID(), activity, session, listed.getId(), listed.getFullName());

        List<Map<String, Object>> missing = activities.missingFromList(activity);

        assertThat(missing).extracting(row -> row.get("personId")).contains(left.getId()).doesNotContain(listed.getId());
        assertThatThrownBy(() -> activities.requireReasonForMissing(activity, "  ")).hasMessageContaining("TRAINING_LIST_MISSING_REASON_REQUIRED");
        activities.requireReasonForMissing(activity, "On leave, listed in the next activity");
    }

    /** Q1 (16/12/2026, closed 17/12/2026): a Suspended person is on the list of people the matrix asks for, labelled; a Terminated one is not. */
    @Test
    void aSuspendedPersonIsInTheMissingListWithTheirStatus() {
        UserAccount listed = fixture.user(department), away = fixture.user(department), gone = fixture.user(department);
        jdbc.update("update app_users set status = 'Suspended' where id = ?", away.getId());
        jdbc.update("update app_users set status = 'Terminated' where id = ?", gone.getId());
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID(), activity = UUID.randomUUID(), session = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, department, "TM-" + matrix.toString().substring(0, 8));
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,1,'DEPARTMENT_GENERAL','Data integrity',true)", UUID.randomUUID(), version);
        activity(activity, "PLANNED");
        jdbc.update("insert into training_sessions(id, activity_id, session_no) values (?,?,1)", session, activity);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,'Data integrity')", UUID.randomUUID(), session);
        jdbc.update("insert into training_participants(id, activity_id, session_id, person_user_id, full_name) values (?,?,?,?,?)", UUID.randomUUID(), activity, session, listed.getId(), listed.getFullName());

        List<Map<String, Object>> missing = activities.missingFromList(activity);

        assertThat(missing).extracting(row -> row.get("personId")).contains(away.getId()).doesNotContain(gone.getId(), listed.getId());
        assertThat(missing.stream().filter(row -> away.getId().equals(row.get("personId"))).findFirst().orElseThrow().get("accountStatus")).isEqualTo("Suspended");
    }

    // ------------------------------------------------------------------ cross-check of 2026-12-15 (Agent 1)

    @Autowired private com.eqms.service.AccessProfileService accessProfiles;
    @Autowired private TrainingFormExportService formExport;

    private void matrixRow(String topic) {
        UUID matrix = jdbc.queryForList("select id from training_matrices where department_id = ?", UUID.class, department).stream().findFirst().orElse(null);
        UUID version;
        if (matrix == null) {
            matrix = UUID.randomUUID();
            version = UUID.randomUUID();
            jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, department, "TM-" + matrix.toString().substring(0, 8));
            jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        } else {
            version = jdbc.queryForObject("select id from training_matrix_versions where matrix_id = ?", UUID.class, matrix);
        }
        int no = 1 + jdbc.queryForObject("select count(*) from training_matrix_rows where version_id = ?", Integer.class, version);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,?,'DEPARTMENT_GENERAL',?,true)", UUID.randomUUID(), version, no, topic);
    }

    private UUID session(UUID activity, int no, String topic, String documentNumber, String revision) {
        UUID session = UUID.randomUUID();
        jdbc.update("insert into training_sessions(id, activity_id, session_no) values (?,?,?)", session, activity, no);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text, document_number, revision_number) values (?,?,?,?,?)", UUID.randomUUID(), session, topic, documentNumber, revision);
        return session;
    }

    private UUID participant(UUID activity, UUID session, UserAccount person) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_participants(id, activity_id, session_id, person_user_id, full_name) values (?,?,?,?,?)", id, activity, session, person.getId(), person.getFullName());
        return id;
    }

    private void trainedOn(UserAccount person, String topic, String documentNumber, String revision) {
        UUID activity = UUID.randomUUID();
        activity(activity, "COMPLETED");
        jdbc.update("""
            insert into training_records(id, person_user_id, activity_id, training_number, topic_text, document_number, document_revision, completed_on, method, result, employee_code, full_name, content_sha256)
            values (?,?,?,?,?,?,?,current_date - 30,'CLASSROOM','PASSED',?,?,repeat('a', 64))
            """, UUID.randomUUID(), person.getId(), activity, "TRN/T/old", topic, documentNumber, revision, person.getEmployeeCode(), person.getFullName());
    }

    private List<Object> missingIds(UUID activity) {
        return activities.missingFromList(activity).stream().map(row -> row.get("personId")).toList();
    }

    @Test
    void aNewRevisionAsksForThePeopleTrainedOnlyOnTheOldOne() {
        UserAccount listed = fixture.user(department), old = fixture.user(department), current = fixture.user(department);
        matrixRow("Data integrity");
        trainedOn(old, "Data integrity", "SOP-X", "1");
        trainedOn(current, "Data integrity", "SOP-X", "2");
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        participant(activity, session(activity, 1, "Data integrity", "SOP-X", "2"), listed);

        assertThat(missingIds(activity)).contains(old.getId()).doesNotContain(current.getId(), listed.getId());
    }

    @Test
    void aPeriodicTrainingAsksForEverybodyOfTheMatrix() {
        UserAccount listed = fixture.user(department), recent = fixture.user(department);
        matrixRow("Data integrity");
        trainedOn(recent, "Data integrity", null, null);
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        jdbc.update("update training_activities set kind = 'PERIODIC' where id = ?", activity);
        participant(activity, session(activity, 1, "Data integrity", null, null), listed);

        assertThat(missingIds(activity)).contains(recent.getId());
    }

    @Test
    void aPersonOnTheSessionOfOneTopicIsStillMissingForAnother() {
        UserAccount person = fixture.user(department), other = fixture.user(department);
        matrixRow("Data integrity");
        matrixRow("Gowning");
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        participant(activity, session(activity, 1, "Data integrity", null, null), person);
        participant(activity, session(activity, 2, "Gowning", null, null), other);

        assertThat(activities.missingFromList(activity)).filteredOn(row -> person.getId().equals(row.get("personId"))).extracting(row -> row.get("topicText")).containsExactly("Gowning");
    }

    @Test
    void failuresOfDifferentTopicsDoNotAddUp() {
        UUID activity = UUID.randomUUID();
        activity(activity, "IN_PROGRESS");
        UserAccount trainee = traineeWithHead();
        Map<String, Object> last = null;
        int no = 0;
        for (String topic : List.of("Data integrity", "Gowning", "Weighing")) {
            UUID row = participant(activity, session(activity, ++no, topic, null, null), trainee);
            jdbc.update("insert into training_assessments(id, participant_id, attempt_no, method, score_obtained, score_max, percent, pass_percent_snapshot, result, assessed_by) values (?,?,1,'TEST',1,10,10,70,'FAILED',?)", UUID.randomUUID(), row, organizer.getId());
            last = jdbc.queryForMap("select * from training_participants where id = ?", row);
        }

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", activity), last, BigDecimal.TEN);

        verifyLimitNotice(0);
    }

    @Test
    void failuresOfTheOriginalAndOfItsSupplementaryTrainingsAddUp() {
        UserAccount trainee = traineeWithHead();
        UUID root = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
        activity(root, "IN_PROGRESS");
        activity(first, "IN_PROGRESS");
        activity(second, "IN_PROGRESS");
        jdbc.update("update training_activities set parent_activity_id = ? where id in (?, ?)", root, first, second);
        participant(root, session(root, 1, "Data integrity", null, null), trainee);
        participant(first, session(first, 1, "Supplementary training: Data integrity", null, null), trainee);
        UUID last = participant(second, session(second, 1, "Supplementary training: Data integrity", null, null), trainee);
        for (UUID row : jdbc.queryForList("select id from training_participants where person_user_id = ?", UUID.class, trainee.getId())) {
            jdbc.update("insert into training_assessments(id, participant_id, attempt_no, method, score_obtained, score_max, percent, pass_percent_snapshot, result, assessed_by) values (?,?,1,'TEST',1,10,10,70,'FAILED',?)", UUID.randomUUID(), row, organizer.getId());
        }

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", second), jdbc.queryForMap("select * from training_participants where id = ?", last), BigDecimal.TEN);

        verifyLimitNotice(1);
    }

    @Test
    void failuresAddUpWhenTheSessionHasSeveralTopics() {
        UserAccount trainee = traineeWithHead();
        UUID root = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
        activity(root, "IN_PROGRESS");
        activity(first, "IN_PROGRESS");
        activity(second, "IN_PROGRESS");
        jdbc.update("update training_activities set parent_activity_id = ? where id in (?, ?)", root, first, second);
        UUID parentSession = session(root, 1, "Data integrity", null, null);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,'Gowning')", UUID.randomUUID(), parentSession);
        UUID p1 = participant(root, parentSession, trainee);
        UUID p2 = participant(first, session(first, 1, "Supplementary training: Data integrity; Gowning", null, null), trainee);
        UUID last = participant(second, session(second, 1, "Supplementary training: Data integrity; Gowning", null, null), trainee);
        for (UUID row : List.of(p1, p2, last)) {
            jdbc.update("insert into training_assessments(id, participant_id, attempt_no, method, score_obtained, score_max, percent, pass_percent_snapshot, result, assessed_by) values (?,?,1,'TEST',1,10,10,70,'FAILED',?)", UUID.randomUUID(), row, organizer.getId());
        }

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", second), jdbc.queryForMap("select * from training_participants where id = ?", last), BigDecimal.TEN);

        verifyLimitNotice(1);
    }

    @Test
    void theHeadIsFoundByTheDepartmentNameWhenTheAccountHasNoDepartmentId() {
        UUID activity = UUID.randomUUID();
        activity(activity, "IN_PROGRESS");
        UserAccount trainee = traineeWithHead();
        jdbc.update("update app_users set department_id = null where id = ?", trainee.getId());
        Map<String, Object> participant = failedParticipant(activity, trainee, 3);

        suspensions.raise(organizer, jdbc.queryForMap("select *, 'Topic' as training_topics from training_activities where id = ?", activity), participant, BigDecimal.TEN);

        verifyLimitNotice(1);
    }

    @Test
    void aProfileThatPeopleHoldIsNotGivenTheOtherSideOfABlockingRule() {
        UserAccount writer = fixture.user(department, "training.assessment.manage");
        UUID profile = jdbc.queryForObject("select access_profile_id from user_access_profiles where user_id = ?", UUID.class, writer.getId());
        UUID set = UUID.randomUUID();
        String tag = set.toString().substring(0, 8);
        jdbc.update("insert into permission_sets(id, code, name) values (?,?,?)", set, "PS_X" + tag, "Cross set " + tag);
        jdbc.update("insert into permission_set_items(permission_set_id, permission_id) select ?, id from permissions where code = 'training.assessment.approve'", set);

        assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(accessProfiles, "linkPermissionSet", profile, set, organizer)).hasMessageContaining("Segregation of Duties");
    }

    private UUID permissionSet(String code) {
        UUID set = UUID.randomUUID();
        String tag = set.toString().substring(0, 8);
        jdbc.update("insert into permission_sets(id, code, name) values (?,?,?)", set, "PS_Y" + tag, "Cross set " + tag);
        jdbc.update("insert into permission_set_items(permission_set_id, permission_id) select ?, id from permissions where code = ?", set, code);
        return set;
    }

    @Test
    void addingBothSidesToAHeldProfileInOneSaveIsRefused() {
        UserAccount holder = fixture.user(department);
        UUID profile = jdbc.queryForObject("select access_profile_id from user_access_profiles where user_id = ?", UUID.class, holder.getId());
        UUID writing = permissionSet("training.assessment.manage"), approving = permissionSet("training.assessment.approve");
        ReflectionTestUtils.invokeMethod(accessProfiles, "linkPermissionSet", profile, writing, organizer);

        assertThatThrownBy(() -> ReflectionTestUtils.invokeMethod(accessProfiles, "linkPermissionSet", profile, approving, organizer)).hasMessageContaining("Segregation of Duties");
    }

    @Test
    void anActivityWithAnUnqualifiedTrainerIsNotSubmittedForApproval() {
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        UUID session = session(activity, 1, "Data integrity", null, null);
        jdbc.update("update training_sessions set trainer_user_id = ? where id = ?", fixture.user(department).getId(), session);

        List<String> blockers = ReflectionTestUtils.invokeMethod(activities, "submitBlockers", jdbc.queryForMap("select * from training_activities where id = ?", activity));

        assertThat(blockers).contains("TRAINING_TRAINER_NOT_QUALIFIED");
    }

    @Test
    void aQualityManagerIsSeenAsManagementOnTheJobAssignment() {
        UserAccount manager = fixture.user(department);
        jdbc.update("update app_users set position = 'QM' where id = ?", manager.getId());
        // the department has a head, so a person who is not seen as management is shown under that head instead
        jdbc.update("update departments set department_head_id = ? where id = ?", fixture.user(department).getId(), department);

        String line = ReflectionTestUtils.invokeMethod(formExport, "assignorLine", Map.of("assignorTitle", "Director", "personUserId", manager.getId()), Map.of());

        assertThat(line).startsWith("Chức danh người giao việc");
    }

    @Test
    void aRetrainingIsNotPrintedAsUnplanned() {
        String kind = ReflectionTestUtils.invokeMethod(TrainingAttendanceListService.class, "kind", Map.of("kind", "RETRAINING", "kind_reason", "FAILED_ASSESSMENT"));

        assertThat(kind).startsWith("Đào tạo lại / Retraining");
    }

    @Test
    void theMatrixFormPrintsThePreparerBeforeTheApprovers() {
        UUID prepared = UUID.randomUUID(), approved = UUID.randomUUID();

        assertThat(TrainingMatrixFormService.signaturesToPrint(Map.of("prepareSignatureId", prepared, "approvers", List.of(Map.of("status", "DONE", "signatureId", approved)))))
                .containsExactly(prepared, approved);
    }

    @Autowired private TrainingMatrixFormService matrixForms;

    /** Item 25: the query that finds refusals runs on the real database (a mock cannot catch a bad cast) and finds nothing for signatures that are not refusals. */
    @Test
    void theRefusalLookupOfTheMatrixFormRunsOnTheRealDatabase() {
        Map<String, Object> version = Map.of("approvers", List.of(Map.of("signatureId", UUID.randomUUID()), Map.of("signatureId", UUID.randomUUID())));

        java.util.Set<UUID> refused = org.springframework.test.util.ReflectionTestUtils.invokeMethod(matrixForms, "refusals", version);

        assertThat(refused).isEmpty();
    }

    // ------------------------------------------------------------------ Q7: the job assignment says what it really rests on

    private Map<String, Object> draft(Map<String, Object> extra, boolean complete) {
        Map<String, Object> j = new java.util.LinkedHashMap<>();
        j.put("id", UUID.randomUUID());
        j.put("status", "DRAFT");
        j.put("eligibility", Map.of("complete", complete));
        j.putAll(extra);
        return j;
    }

    @Test
    void anAssignmentByApprovedExceptionNamesTheApproverAndTheReason() {
        UserAccount approver = fixture.user(department);

        String line = formExport.basisLine(draft(Map.of("exceptionApprovedBy", approver.getId(), "exceptionReason", "Urgent cover"), false));

        assertThat(line).startsWith("Giao việc theo ngoại lệ đã duyệt").contains(approver.getFullName()).contains("Urgent cover");
    }

    @Test
    void aDraftWhoseTrainingIsNotCompleteIsNotExported() {
        assertThatThrownBy(() -> formExport.basisLine(draft(Map.of(), false))).hasMessageContaining("TRAINING_MATRIX_INCOMPLETE");
        assertThat(formExport.basisLine(draft(Map.of(), true))).isNull();
    }

    @Test
    void theSentenceOfTheFormIsReplacedByTheExceptionLine() throws Exception {
        java.io.ByteArrayOutputStream in = new java.io.ByteArrayOutputStream();
        try (org.apache.poi.xwpf.usermodel.XWPFDocument doc = new org.apache.poi.xwpf.usermodel.XWPFDocument()) {
            doc.createParagraph().createRun().setText("Đã hoàn thiện đào tạo theo ma trận/ Completing training according training matrix: TM-1 v2");
            doc.write(in);
        }

        byte[] out = TrainingFormExportService.withBasisLine(in.toByteArray(), "Giao việc theo ngoại lệ đã duyệt");

        try (org.apache.poi.xwpf.usermodel.XWPFDocument doc = new org.apache.poi.xwpf.usermodel.XWPFDocument(new java.io.ByteArrayInputStream(out))) {
            assertThat(doc.getParagraphs().get(0).getText()).isEqualTo("Giao việc theo ngoại lệ đã duyệt");
        }
    }

    // ------------------------------------------------------------------ Q9: who is looked for depends on who organizes

    @Test
    void aDepartmentLooksForItsOwnPeopleOnlyAndQualityAssuranceForTheWholePlant() {
        UUID other = fixture.department();
        UserAccount listed = fixture.user(department), own = fixture.user(department), outsider = fixture.user(other);
        matrixRow("Data integrity");
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, other, "TM-" + matrix.toString().substring(0, 8));
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,1,'DEPARTMENT_GENERAL','Data integrity',true)", UUID.randomUUID(), version);
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        participant(activity, session(activity, 1, "Data integrity", null, null), listed);

        assertThat(missingIds(activity)).contains(own.getId()).doesNotContain(outsider.getId());

        jdbc.update("update training_settings set qa_department_id = ? where id = 1", department);
        assertThat(missingIds(activity)).contains(own.getId(), outsider.getId());
    }

    // ------------------------------------------------------------------ Q10: a self-reading is held when everyone has read

    private UUID selfReadingLine(LocalDate month, LocalDate secondReadOn) {
        UUID line = requirementLine(month, true);
        UUID activity = jdbc.queryForObject("select activity_id from training_requirement_lines where id = ?", UUID.class, line);
        UUID session = jdbc.queryForObject("select id from training_sessions where activity_id = ?", UUID.class, activity);
        jdbc.update("update training_sessions set method = 'SELF_READING', assessment_method = 'SELF_READING_CONFIRMATION' where id = ?", session);
        UUID first = participant(activity, session, fixture.user(department)), second = participant(activity, session, fixture.user(department));
        read(first, month.plusDays(5));
        if (secondReadOn != null) read(second, secondReadOn);
        return line;
    }

    private void read(UUID participant, LocalDate on) {
        jdbc.update("update training_participants set state = 'READ_CONFIRMED', read_confirmed_at = ? where id = ?",
                java.sql.Timestamp.from(on.atTime(12, 0).atZone(TrainingNumberService.ZONE).toInstant()), participant);
    }

    @Test
    void aSelfReadingSomeoneHasNotReadByTheEndOfTheMonthIsMoved() {
        LocalDate month = LocalDate.of(2026, 11, 1);
        UUID all = selfReadingLine(month, month.plusDays(29));
        UUID notYet = selfReadingLine(month, null);
        UUID late = selfReadingLine(month, month.plusMonths(1));

        ReflectionTestUtils.invokeMethod(scheduler, "linesMovedToNextMonth", LocalDate.of(2026, 12, 1));

        assertThat(moved(all)).isFalse();
        assertThat(moved(notYet)).isTrue();
        assertThat(moved(late)).isTrue();
    }

    // ------------------------------------------------------------------ C1, C3, C4 (owner 2026-12-15, "làm theo khuyến nghị")

    @Test
    void aPassedSupplementaryTrainingCountsForARequirementThatIsOnlyATopicName() {
        UserAccount person = fixture.user(department);
        trainedOn(person, "Supplementary training: Data integrity", null, null);

        assertThat(jdbc.queryForObject("select training_topic_key('Supplementary training: Data  Integrity') = training_topic_key('data integrity')", Boolean.class)).isTrue();
        assertThat(jdbc.queryForObject("select status from training_requirement_state(?, null, 'Data integrity', false)", String.class, person.getId())).isEqualTo("OK");
    }

    @Test
    void aTrainingOfTheCompanyUnitsLooksAtTheWholePlant() {
        UUID other = fixture.department();
        UserAccount listed = fixture.user(department), outsider = fixture.user(other);
        matrixRow("Data integrity");
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, other, "TM-" + matrix.toString().substring(0, 8));
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,1,'DEPARTMENT_GENERAL','Data integrity',true)", UUID.randomUUID(), version);
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        UUID session = session(activity, 1, "Data integrity", null, null);
        participant(activity, session, listed);

        jdbc.update("update training_sessions set training_unit = 'RELATED' where id = ?", session);
        assertThat(missingIds(activity)).doesNotContain(outsider.getId());

        jdbc.update("update training_sessions set training_unit = 'HR' where id = ?", session);
        assertThat(missingIds(activity)).contains(outsider.getId());

        jdbc.update("update training_sessions set training_unit = null where id = ?", session);
        jdbc.update("update training_settings set hr_department_id = ? where id = 1", department);
        assertThat(missingIds(activity)).contains(outsider.getId());
    }

    @Test
    void onlyATraineeWhoHasNotReadAndIsNotAbsentKeepsASelfReadingFromCounting() {
        LocalDate month = LocalDate.of(2026, 11, 1);
        UUID absent = selfReadingLine(month, null);
        UUID plannedAbsence = selfReadingLine(month, null);
        UUID attendee = selfReadingLine(month, null);
        UUID trainee = selfReadingLine(month, null);
        jdbc.update("update training_participants set state = 'ABSENT' where id = (select p.id from training_participants p join training_requirement_lines l on l.activity_id = p.activity_id where l.id = ? and p.state = 'INVITED')", absent);
        jdbc.update("update training_participants set planned_absence = 'Leave' where id = (select p.id from training_participants p join training_requirement_lines l on l.activity_id = p.activity_id where l.id = ? and p.state = 'INVITED')", plannedAbsence);
        jdbc.update("update training_participants set participation_role = 'ATTENDEE', participation_reason = 'Only present' where id = (select p.id from training_participants p join training_requirement_lines l on l.activity_id = p.activity_id where l.id = ? and p.state = 'INVITED')", attendee);

        ReflectionTestUtils.invokeMethod(scheduler, "linesMovedToNextMonth", LocalDate.of(2026, 12, 1));

        assertThat(moved(absent)).isFalse();
        assertThat(moved(plannedAbsence)).isFalse();
        assertThat(moved(attendee)).isFalse();
        assertThat(moved(trainee)).isTrue();
    }

    // ------------------------------------------------------------------ cross-check of C1 and C3 (Agent 1)

    @Test
    void theCompanyUnitOfOneSessionDoesNotWidenTheOtherSessions() {
        UUID other = fixture.department();
        UserAccount listed = fixture.user(department), outsider = fixture.user(other);
        UUID matrix = UUID.randomUUID(), version = UUID.randomUUID();
        jdbc.update("insert into training_matrices(id, department_id, code, scope) values (?,?,?,'DEPARTMENT')", matrix, other, "TM-" + matrix.toString().substring(0, 8));
        jdbc.update("insert into training_matrix_versions(id, matrix_id, version_no, status) values (?,?,1,'EFFECTIVE')", version, matrix);
        int no = 0;
        for (String topic : List.of("Data integrity", "Gowning")) {
            jdbc.update("insert into training_matrix_rows(id, version_id, row_no, row_group, topic_text, all_employees) values (?,?,?,'DEPARTMENT_GENERAL',?,true)", UUID.randomUUID(), version, ++no, topic);
        }
        UUID activity = UUID.randomUUID();
        activity(activity, "PLANNED");
        UUID unitSession = session(activity, 1, "Data integrity", null, null), ownSession = session(activity, 2, "Gowning", null, null);
        jdbc.update("update training_sessions set training_unit = 'QA' where id = ?", unitSession);
        jdbc.update("update training_sessions set training_unit = 'RELATED' where id = ?", ownSession);
        participant(activity, unitSession, listed);
        participant(activity, ownSession, listed);

        assertThat(activities.missingFromList(activity)).filteredOn(row -> outsider.getId().equals(row.get("personId"))).extracting(row -> row.get("topicText")).containsExactly("Data integrity");
    }

    private UUID supplementaryOf(UUID original, String status) {
        UUID child = UUID.randomUUID();
        activity(child, status);
        jdbc.update("update training_activities set parent_activity_id = ?, kind = 'RETRAINING', kind_reason = 'FAILED_ASSESSMENT' where id = ?", original, child);
        return child;
    }

    @Autowired private TrainingComplianceService compliance;

    @Test
    void aSupplementaryTrainingIsNotOfferedAsAPlaceToOtherPeopleOfTheTopic() {
        UserAccount viewer = fixture.user(department, "training.compliance.view", "training.activity.organize");
        UserAccount missing = fixture.user(department);
        matrixRow("Data integrity");
        UUID original = UUID.randomUUID();
        activity(original, "COMPLETED");
        UUID child = supplementaryOf(original, "PLANNED");
        UUID session = session(child, 1, "Supplementary training: Data integrity", null, null);

        assertThat(compliance.plannedTrainings(viewer, "Data integrity", null)).extracting(row -> row.get("activityId")).doesNotContain(child);
        assertThat(activities.suggestedParticipants(viewer, child, session)).extracting(row -> row.get("personId")).doesNotContain(missing.getId());
    }

    @Test
    void aSupplementarySessionKeepsOneTopicForEachTopicOfTheOriginalSession() {
        UUID original = UUID.randomUUID();
        activity(original, "COMPLETED");
        UUID parentSession = session(original, 1, "Data integrity", null, null);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text) values (?,?,'Gowning')", UUID.randomUUID(), parentSession);
        jdbc.update("update training_sessions set method = 'CLASSROOM', assessment_method = 'TEST', location_type = 'ONSITE', venue = 'Room 1' where id = ?", parentSession);
        UUID child = supplementaryOf(original, "PLANNED");

        ReflectionTestUtils.invokeMethod(activities, "copySession", fixture.user(department, "training.activity.organize", "training.activity.view"), jdbc.queryForMap("select * from training_sessions where id = ?", parentSession), child);

        assertThat(jdbc.queryForList("select t.topic_text from training_session_topics t join training_sessions s on s.id = t.session_id where s.activity_id = ? order by t.topic_text", String.class, child))
                .containsExactly("Supplementary training: Data integrity", "Supplementary training: Gowning");
    }
}
