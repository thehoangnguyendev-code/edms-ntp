package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.ElectronicSignatureService;
import com.eqms.service.SignatureTokenConsumptionService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/**
 * DEC-TRAINING-2026-12-12-01 (SOP.0003 5.3.1 and 5.3.10): a person of senior management whose account has no department is trained under the QA department of Training Properties.
 * The account keeps its department blank; the matrix, the hidden position and the position record carry the QA department, so the person is in the lists of QA.
 */
@SpringBootTest
@Transactional
class TrainingSeniorUnderQaIntegrationTest {

    @Autowired private TrainingMatrixService matrices;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private EntityManager entities;
    @Autowired private TrainingMatrixCompletionService completion;
    @Autowired private TrainingActivityService activities;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private UUID qa, title;
    private UserAccount qaStaff, approver, director, colleague;

    @BeforeEach
    void setUp() {
        TrainingFlowFixture fixture = new TrainingFlowFixture(jdbc, users);
        qa = fixture.department();
        title = fixture.jobTitle(null, true);
        qaStaff = fixture.user(qa, "training.matrix.manage", "training.matrix.view", "training.matrix.manage_senior", "training.approval.designate");
        approver = fixture.user(qa, "training.matrix.approve", "training.matrix.view");
        colleague = fixture.user(qa);
        director = fixture.holding(fixture.user(qa), title);
        // the director has no department of their own
        jdbc.update("update app_users set department = null, department_id = null where id = ?", director.getId());
        entities.clear();
        jdbc.update("update training_settings set qa_department_id = ? where id = 1", qa);
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private static UUID id(Map<String, Object> version) { return (UUID) version.get("id"); }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> version, String key) { return (List<Map<String, Object>>) version.get(key); }

    private Map<String, Object> effective(UserAccount preparer, Map<String, Object> draft, TrainingMatrixService.RowRequest row) {
        return effective(preparer, approver, draft, row);
    }

    private Map<String, Object> effective(UserAccount preparer, UserAccount approver, Map<String, Object> draft, TrainingMatrixService.RowRequest row) {
        Map<String, Object> saved = matrices.save(preparer, id(draft), new TrainingMatrixService.SaveRequest((Integer) draft.get("version"), "change", List.of(row)));
        Map<String, Object> sent = matrices.submit(preparer, id(draft), new TrainingMatrixService.SubmitRequest((Integer) saved.get("version"), "token", approver.getId()));
        return matrices.approve(approver, id(draft), new TrainingMatrixService.SignRequest((Integer) sent.get("version"), "token"));
    }

    private Map<String, Object> seniorEffective(String topic) {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, director.getId());
        UUID column = (UUID) list(draft, "positions").getFirst().get("id");
        return effective(qaStaff, draft, new TrainingMatrixService.RowRequest("DEPARTMENT_GENERAL", topic, null, true, null, List.of(column), false, false, null, "CLASSROOM"));
    }

    private void departmentGeneralTopic(String topic) {
        Map<String, Object> draft = matrices.createMatrix(qaStaff, qa);
        effective(qaStaff, draft, new TrainingMatrixService.RowRequest("DEPARTMENT_GENERAL", topic, null, true, null, List.of(), true, false, null, "CLASSROOM"));
    }

    /** The topics the coverage query of the compliance screens gives for one person of the department. */
    private List<String> coverage(UserAccount person) {
        return jdbc.queryForList(TrainingComplianceService.coverageSql("?::uuid"), qa).stream().filter(r -> person.getId().equals(r.get("pid"))).map(r -> String.valueOf(r.get("title"))).toList();
    }

    @Test
    void theMatrixOfAPersonWithoutDepartmentIsKeptUnderTheQaDepartment() {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, director.getId());

        UUID matrix = (UUID) draft.get("matrixId");
        assertThat(jdbc.queryForObject("select department_id from training_matrices where id = ?", UUID.class, matrix)).isEqualTo(qa);
        assertThat(jdbc.queryForObject("select r.department_id from training_matrices m join training_job_roles r on r.id = m.position_id where m.id = ?", UUID.class, matrix)).isEqualTo(qa);
        assertThat(draft.get("departmentName")).isNotNull();
        // the account is not changed: the person still belongs to no department
        assertThat(jdbc.queryForObject("select department_id from app_users where id = ?", UUID.class, director.getId())).isNull();
        assertThat(jdbc.queryForObject("select coalesce(department, '') from app_users where id = ?", String.class, director.getId())).isEmpty();
    }

    @Test
    void withoutAQaDepartmentInTrainingPropertiesTheMatrixIsRefusedInsteadOfLeavingTheDirectorOutOfEveryList() {
        jdbc.update("update training_settings set qa_department_id = null where id = 1");

        assertThatThrownBy(() -> matrices.createSeniorMatrix(qaStaff, director.getId())).hasMessageContaining("TRAINING_SENIOR_QA_DEPARTMENT_REQUIRED");
        assertThat(jdbc.queryForObject("select count(*) from training_job_roles where holder_user_id = ?", Integer.class, director.getId())).isZero();
    }

    @Test
    void aPersonWhoHasADepartmentKeepsItAndTheQaSettingIsNotUsed() {
        UUID other = new TrainingFlowFixture(jdbc, users).department();
        UserAccount manager = new TrainingFlowFixture(jdbc, users).holding(new TrainingFlowFixture(jdbc, users).user(other), title);
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());

        assertThat(jdbc.queryForObject("select department_id from training_matrices where id = ?", UUID.class, draft.get("matrixId"))).isEqualTo(other);
    }

    @Test
    void theDirectorIsInTheComplianceOfQaOnTheirOwnTopicsAndNotOnTheGeneralTopicsOfQa() {
        seniorEffective("Leadership");
        departmentGeneralTopic("QA general topic");

        assertThat(coverage(director)).containsExactly("Leadership");
        // a colleague of the department is asked the general topic, so the rule only leaves the director out
        assertThat(coverage(colleague)).containsExactly("QA general topic");
    }

    @Test
    void thePlantWideTopicsReachTheDirectorToo() {
        seniorEffective("Leadership");
        UUID factory = new TrainingFlowFixture(jdbc, users).department();
        UserAccount plantPreparer = new TrainingFlowFixture(jdbc, users).user(factory, "training.matrix.manage", "training.matrix.view", "training.admin.manage", "training.approval.designate");
        Map<String, Object> draft = matrices.createMatrix(plantPreparer, factory, true);
        UserAccount plantApprover = new TrainingFlowFixture(jdbc, users).user(factory, "training.matrix.approve", "training.matrix.view", "training.admin.manage");
        effective(plantPreparer, plantApprover, draft, new TrainingMatrixService.RowRequest("FACTORY_GENERAL", "Data integrity", null, true, null, List.of(), true, false, null, "CLASSROOM"));

        assertThat(coverage(director)).containsExactlyInAnyOrder("Leadership", "Data integrity");
    }

    @Test
    void theDirectorIsOfTheDepartmentForTheListOfPeopleToBeTrainedOnANewDocument() {
        seniorEffective("Leadership");

        Integer inList = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and " + TrainingRequiredListService.OF_THE_DEPARTMENT, Integer.class, director.getId(), qa, qa);
        Integer someoneElse = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and " + TrainingRequiredListService.OF_THE_DEPARTMENT, Integer.class, approver.getId(), UUID.randomUUID(), UUID.randomUUID());

        assertThat(inList).isEqualTo(1);
        assertThat(someoneElse).isZero();
    }

    @Test
    void thePersonWithoutDepartmentIsNotReportedAsAMistakeInTheirAccount() {
        seniorEffective("Leadership");

        Integer unnamed = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and u.status = 'Active' and not exists (select 1 from departments x where lower(trim(x.name)) = lower(trim(u.department)))"
                + " and not exists (select 1 from training_person_positions sp join training_job_roles sr on sr.id = sp.position_id and sr.holder_user_id = u.id where sp.person_user_id = u.id and sp.valid_to is null)", Integer.class, director.getId());
        assertThat(unnamed).isZero();
    }

    private Map<String, Object> grid(UserAccount viewer, UUID position) {
        return completion.completion(viewer, qa, position, null, null, false, 1, 50, 1, 50);
    }

    @SuppressWarnings("unchecked")
    private static List<UUID> people(Map<String, Object> grid) {
        return ((List<Map<String, Object>>) grid.get("data")).stream().map(e -> (UUID) e.get("personId")).toList();
    }

    @SuppressWarnings("unchecked")
    private static List<String> titles(Map<String, Object> grid) {
        return ((List<Map<String, Object>>) grid.get("columns")).stream().map(c -> String.valueOf(c.get("title"))).toList();
    }

    @Test
    void theGridOfADepartmentHoldsNeitherTheRowsNorThePeopleOfASeniorMatrix() {
        seniorEffective("Leadership");
        departmentGeneralTopic("QA general topic");
        UserAccount viewer = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view", "training.matrix.view", "training.senior_status.view");

        Map<String, Object> grid = grid(viewer, TrainingMatrixCompletionService.ALL_EMPLOYEES);

        assertThat(titles(grid)).containsExactly("QA general topic");
        assertThat(people(grid)).contains(colleague.getId()).doesNotContain(director.getId());
        assertThat(completion.positions(viewer, qa, false)).noneMatch(p -> String.valueOf(p.get("name")).contains(director.getFullName()));
    }

    @Test
    @SuppressWarnings("unchecked")
    void aSeniorManagerHasTheirOwnGridWithOneColumnNamedByTheTitle() {
        seniorEffective("Leadership");
        departmentGeneralTopic("QA general topic");
        UserAccount viewer = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view", "training.matrix.view", "training.senior_status.view");
        String titleName = jdbc.queryForObject("select name from positions where id = ?", String.class, title);
        UUID role = jdbc.queryForObject("select id from training_job_roles where holder_user_id = ?", UUID.class, director.getId());

        Map<String, Object> listed = completion.positions(viewer, null, true).stream().filter(p -> role.equals(p.get("id"))).findFirst().orElseThrow();
        assertThat(listed.get("name")).isEqualTo(titleName);
        assertThat(listed.get("departmentId")).isEqualTo(qa);

        Map<String, Object> grid = grid(viewer, role);
        assertThat(titles(grid)).containsExactly("Leadership");
        List<Map<String, Object>> columns = (List<Map<String, Object>>) grid.get("positionColumns");
        assertThat(columns).hasSize(1);
        assertThat(columns.getFirst().get("name")).isEqualTo(titleName);
        Map<String, Object> cell = (Map<String, Object>) ((Map<?, ?>) columns.getFirst().get("cells")).values().iterator().next();
        assertThat(cell.get("status")).isEqualTo("REQUIRED");
        assertThat(cell.get("total")).isEqualTo(1);
        assertThat(((List<Map<String, Object>>) cell.get("people")).getFirst().get("personId")).isEqualTo(director.getId());
    }

    @Test
    void withoutThePermissionToSeeSeniorStatusNoSeniorMatrixIsOfferedAndItsCellIsRefused() {
        seniorEffective("Leadership");
        UserAccount plain = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view", "training.matrix.view");
        UserAccount allowed = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view", "training.matrix.view", "training.senior_status.view");
        UUID row = jdbc.queryForObject("select r.id from training_effective_requirements r where r.department_id = ? and r.topic_text = 'Leadership'", UUID.class, qa);
        UUID role = jdbc.queryForObject("select id from training_job_roles where holder_user_id = ?", UUID.class, director.getId());

        assertThat(completion.positions(plain, null, true)).noneMatch(p -> role.equals(p.get("id")));
        assertThat(completion.positions(allowed, null, true)).anyMatch(p -> role.equals(p.get("id")));
        assertThat(people(grid(plain, role))).doesNotContain(director.getId());
        assertThatThrownBy(() -> completion.cellDetail(plain, qa, director.getId(), row)).isInstanceOf(SecurityException.class);
        assertThat(completion.cellDetail(allowed, qa, director.getId(), row)).isNotEmpty();
    }

    @Autowired private TrainingComplianceService compliance;

    @Test
    @SuppressWarnings("unchecked")
    void theComplianceListsAndFiguresLeaveTheDirectorOutForAViewerWithoutThePermission() {
        seniorEffective("Leadership");
        UserAccount plain = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view");
        UserAccount allowed = new TrainingFlowFixture(jdbc, users).user(qa, "training.compliance.view", "training.senior_status.view");

        List<Object> without = ((List<Map<String, Object>>) compliance.coverage(plain, qa, null, false, null, null, null, 1, 100).get("data")).stream().map(r -> r.get("pid")).toList();
        List<Object> with = ((List<Map<String, Object>>) compliance.coverage(allowed, qa, null, false, null, null, null, 1, 100).get("data")).stream().map(r -> r.get("pid")).toList();
        assertThat(without).doesNotContain(director.getId());
        assertThat(with).contains(director.getId());
        long peopleWithout = ((Number) compliance.summary(plain, qa).get("people")).longValue();
        long peopleWith = ((Number) compliance.summary(allowed, qa).get("people")).longValue();
        assertThat(peopleWith).isGreaterThan(peopleWithout);
    }

    @Test
    void theTrainingPermissionToSeeSeniorStatusIsGivenToTheQaManagerSampleProfile() {
        assertThat(jdbc.queryForObject("""
                select count(*) from roles r join access_profile_permission_sets aps on aps.access_profile_id = r.id join permission_set_items i on i.permission_set_id = aps.permission_set_id
                  join permissions p on p.id = i.permission_id where r.code = 'TRN_QA_MANAGER' and p.code = 'training.senior_status.view'
                """, Integer.class)).isEqualTo(1);
    }

    @Test
    void theSuggestedPeopleOfASessionOnAPlantWideTopicIncludeTheDirectorForAnOrganizerOfQa() {
        seniorEffective("Leadership");
        UUID plant = new TrainingFlowFixture(jdbc, users).department();
        UserAccount plantPreparer = new TrainingFlowFixture(jdbc, users).user(plant, "training.matrix.manage", "training.matrix.view", "training.admin.manage", "training.approval.designate");
        UserAccount plantApprover = new TrainingFlowFixture(jdbc, users).user(plant, "training.matrix.approve", "training.matrix.view", "training.admin.manage");
        effective(plantPreparer, plantApprover, matrices.createMatrix(plantPreparer, plant, true),
                new TrainingMatrixService.RowRequest("FACTORY_GENERAL", "Data integrity", null, true, null, List.of(), true, false, null, "CLASSROOM"));
        UUID activity = UUID.randomUUID(), session = UUID.randomUUID();
        jdbc.update("insert into training_activities(id,training_number,base_number,organizer_department_id,year,serial,kind,status) values(?,?,?,?,2026,998,'UNPLANNED','PLANNED')", activity, "Q-" + activity, "Q-" + activity, qa);
        jdbc.update("insert into training_sessions(id,activity_id,session_no,method,assessment_method) values(?,?,1,'CLASSROOM','TEST')", session, activity);
        jdbc.update("insert into training_session_topics(id,session_id,topic_text) values(gen_random_uuid(),?,?)", session, "Data integrity");
        UserAccount organizer = new TrainingFlowFixture(jdbc, users).user(qa, "training.activity.organize", "training.activity.view");

        List<Map<String, Object>> suggested = activities.suggestedParticipants(organizer, activity, session);

        assertThat(suggested).extracting(r -> r.get("personId")).contains(director.getId(), colleague.getId());
    }

    @Test
    void aSecondDirectorWithoutDepartmentGetsTheirOwnMatrixUnderQaAndTheFirstOneIsReplaced() {
        Map<String, Object> first = seniorEffective("Leadership");
        UserAccount successor = new TrainingFlowFixture(jdbc, users).holding(new TrainingFlowFixture(jdbc, users).user(qa), title);
        jdbc.update("update app_users set department = null, department_id = null where id = ?", successor.getId());
        jdbc.update("update app_users set position = 'Adviser' where id = ?", director.getId());
        entities.clear();

        Map<String, Object> second = matrices.createSeniorMatrix(qaStaff, successor.getId());

        assertThat(second.get("matrixId")).isNotEqualTo(first.get("matrixId"));
        assertThat(jdbc.queryForObject("select department_id from training_matrices where id = ?", UUID.class, second.get("matrixId"))).isEqualTo(qa);
        UUID column = (UUID) list(second, "positions").getFirst().get("id");
        effective(qaStaff, second, new TrainingMatrixService.RowRequest("DEPARTMENT_GENERAL", "Leadership", null, true, null, List.of(column), false, false, null, "CLASSROOM"));
        assertThat(matrices.version(qaStaff, id(first)).get("status")).isEqualTo("OBSOLETED");
        assertThat(coverage(successor)).containsExactly("Leadership");
    }

    @Test
    void theMigrationMovesAMatrixMadeWithoutDepartmentUnderQa() throws Exception {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, director.getId());
        UUID matrix = (UUID) draft.get("matrixId");
        // what V994 left behind: no department on the matrix, the hidden position and the position record
        jdbc.update("update training_matrices set department_id = null where id = ?", matrix);
        jdbc.update("update training_job_roles set department_id = null where holder_user_id = ?", director.getId());
        jdbc.update("insert into training_person_positions(id, person_user_id, position_id, department_id, source) select gen_random_uuid(), ?, id, null, 'SENIOR_MATRIX' from training_job_roles where holder_user_id = ?", director.getId(), director.getId());

        String script = new String(getClass().getResourceAsStream("/db/migration/V996__senior_without_department_trained_under_qa.sql").readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        for (String statement : script.replaceAll("(?m)^--.*$", "").split(";")) if (!statement.isBlank()) jdbc.execute(statement);

        assertThat(jdbc.queryForObject("select department_id from training_matrices where id = ?", UUID.class, matrix)).isEqualTo(qa);
        assertThat(jdbc.queryForObject("select department_id from training_job_roles where holder_user_id = ?", UUID.class, director.getId())).isEqualTo(qa);
        assertThat(jdbc.queryForObject("select department_id from training_person_positions where person_user_id = ? and source = 'SENIOR_MATRIX'", UUID.class, director.getId())).isEqualTo(qa);
    }

    @Test
    void theMigrationLeavesAMatrixAloneWhenTrainingPropertiesNamesNoQaDepartment() throws Exception {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, director.getId());
        UUID matrix = (UUID) draft.get("matrixId");
        jdbc.update("update training_matrices set department_id = null where id = ?", matrix);
        jdbc.update("update training_settings set qa_department_id = null where id = 1");

        String script = new String(getClass().getResourceAsStream("/db/migration/V996__senior_without_department_trained_under_qa.sql").readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        for (String statement : script.replaceAll("(?m)^--.*$", "").split(";")) if (!statement.isBlank()) jdbc.execute(statement);

        assertThat(jdbc.queryForObject("select department_id from training_matrices where id = ?", UUID.class, matrix)).isNull();
    }

    @Test
    void theDirectorIsOfTheQaDepartmentForTheAnnualPrintBatchesTheRetentionAndTheSuspensionLists() {
        seniorEffective("Leadership");
        String qaName = jdbc.queryForObject("select name from departments where id = ?", String.class, qa);
        UUID other = new TrainingFlowFixture(jdbc, users).department();
        String otherName = jdbc.queryForObject("select name from departments where id = ?", String.class, other);

        Integer named = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and " + TrainingPeople.IN_DEPARTMENT_NAMED, Integer.class, director.getId(), qaName, qaName);
        Integer namedOther = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and " + TrainingPeople.IN_DEPARTMENT_NAMED, Integer.class, director.getId(), otherName, otherName);
        Integer joined = jdbc.queryForObject("select count(*) from app_users u join departments d on d.id = ? and " + TrainingPeople.IN_DEPARTMENT_JOINED + " where u.id = ?", Integer.class, qa, director.getId());
        Integer joinedOther = jdbc.queryForObject("select count(*) from app_users u join departments d on d.id = ? and " + TrainingPeople.IN_DEPARTMENT_JOINED + " where u.id = ?", Integer.class, other, director.getId());
        Integer colleagueNamed = jdbc.queryForObject("select count(*) from app_users u where u.id = ? and " + TrainingPeople.IN_DEPARTMENT_NAMED, Integer.class, colleague.getId(), qaName, qaName);

        assertThat(named).isEqualTo(1);
        assertThat(namedOther).isZero();
        assertThat(joined).isEqualTo(1);
        assertThat(joinedOther).isZero();
        assertThat(colleagueNamed).isEqualTo(1);
    }
}
