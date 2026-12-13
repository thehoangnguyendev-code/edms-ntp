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

/** Owner 2026-12-11 (second decision of the day): the matrix of senior management is for a job title and the person who holds it; a new holder gets a new matrix. */
@SpringBootTest
@Transactional
class TrainingSeniorMatrixIntegrationTest {

    @Autowired private TrainingMatrixService matrices;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private EntityManager entities;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private TrainingFlowFixture fixture;
    private UUID department, staff, title;
    private UserAccount head, qaStaff, approver, manager;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        staff = fixture.position(department, false);
        title = fixture.jobTitle(department, true);
        head = fixture.user(department, "training.matrix.manage", "training.matrix.view", "training.approval.designate");
        qaStaff = fixture.user(department, "training.matrix.manage", "training.matrix.view", "training.matrix.manage_senior", "training.approval.designate");
        approver = fixture.user(department, "training.matrix.approve", "training.matrix.view");
        manager = fixture.holding(fixture.user(department), title);
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private static UUID id(Map<String, Object> version) {
        return (UUID) version.get("id");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> version, String key) {
        return (List<Map<String, Object>>) version.get(key);
    }

    private static UUID column(Map<String, Object> version) {
        return (UUID) list(version, "positions").getFirst().get("id");
    }

    private static TrainingMatrixService.SaveRequest topic(Map<String, Object> version, String topic, String method) {
        return new TrainingMatrixService.SaveRequest((Integer) version.get("version"), "change",
                List.of(new TrainingMatrixService.RowRequest("DEPARTMENT_GENERAL", topic, null, true, null, List.of(column(version)), false, false, null, method)));
    }

    private Map<String, Object> makeEffective(Map<String, Object> draft, String topic) {
        Map<String, Object> saved = matrices.save(qaStaff, id(draft), topic(draft, topic, "SELF_READING"));
        Map<String, Object> sent = matrices.submit(qaStaff, id(draft), new TrainingMatrixService.SubmitRequest((Integer) saved.get("version"), "token", approver.getId()));
        return matrices.approve(approver, id(draft), new TrainingMatrixService.SignRequest((Integer) sent.get("version"), "token"));
    }

    private List<UUID> trainedOn(String topic) {
        return jdbc.queryForList("""
                select tp.person_user_id from training_effective_requirements r join training_matrix_cells c on c.row_id = r.id
                  join training_person_positions tp on tp.position_id = c.position_id and tp.valid_to is null
                 where r.department_id = ? and r.topic_text = ?""", UUID.class, department, topic);
    }

    @Test
    void theMatrixIsMadeForAPersonWhoHoldsASeniorJobTitle() {
        assertThat(((List<?>) matrices.seniorCandidates(qaStaff, null, 1, 50).get("data")).toString()).contains(manager.getFullName()).doesNotContain(approver.getFullName());
        assertThatThrownBy(() -> matrices.seniorCandidates(head, null, 1, 50)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> matrices.createSeniorMatrix(head, manager.getId())).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> matrices.createSeniorMatrix(qaStaff, approver.getId())).hasMessageContaining("TRAINING_MATRIX_PERSON_INVALID");

        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());

        assertThat(draft.get("scope")).isEqualTo("POSITION");
        assertThat(draft.get("holderName")).isEqualTo(manager.getFullName());
        assertThat(String.valueOf(draft.get("positionName"))).startsWith("Test title");
        assertThat(list(draft, "positions")).hasSize(1);
        assertThatThrownBy(() -> matrices.createSeniorMatrix(qaStaff, manager.getId())).hasMessageContaining("TRAINING_MATRIX_EXISTS");
    }

    @Test
    void theHolderIsTrainedOnItOnlyOnceItIsEffective() {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());
        matrices.save(qaStaff, id(draft), topic(draft, "Leadership", "CLASSROOM"));
        assertThat(trainedOn("Leadership")).isEmpty();

        Map<String, Object> effective = makeEffective(matrices.version(qaStaff, id(draft)), "Leadership");

        assertThat(trainedOn("Leadership")).containsExactly(manager.getId());
        assertThat(list(effective, "rows").getFirst().get("trainingMethod")).isEqualTo("SELF_READING");
        assertThat(list(effective, "rows").getFirst().get("allEmployees")).isEqualTo(false);
    }

    @Test
    void aTrainingMethodThatDoesNotExistIsRefused() {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());
        assertThatThrownBy(() -> matrices.save(qaStaff, id(draft), topic(draft, "Leadership", "TELEPATHY"))).hasMessageContaining("TRAINING_MATRIX_ROW_INVALID");
    }

    @Test
    void aNewHolderGetsANewMatrixWhichStartsFromTheOldOneAndReplacesIt() {
        Map<String, Object> first = makeEffective(matrices.createSeniorMatrix(qaStaff, manager.getId()), "Leadership");
        UserAccount successor = fixture.holding(fixture.user(department), title);
        jdbc.update("update app_users set position = 'Adviser' where id = ?", manager.getId());
        entities.clear();

        Map<String, Object> second = matrices.createSeniorMatrix(qaStaff, successor.getId());

        assertThat(second.get("matrixId")).isNotEqualTo(first.get("matrixId"));
        assertThat(list(second, "rows")).extracting(r -> r.get("topicText"), r -> r.get("trainingMethod"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple("Leadership", "SELF_READING"));

        makeEffective(second, "Leadership");

        assertThat(trainedOn("Leadership")).containsExactly(successor.getId());
        assertThat(matrices.version(qaStaff, id(first)).get("status")).isEqualTo("OBSOLETED");
        // the replaced matrix has no version in use or being prepared: the list still says which one to open
        assertThat(list(matrices.matrices(qaStaff, null, null, "code", "asc", 1, 100), "data"))
                .filteredOn(m -> first.get("matrixId").equals(m.get("id"))).extracting(m -> m.get("lastVersionId")).containsExactly(first.get("id"));
    }

    @Test
    void theMatrixOfSomeoneWhoNoLongerHoldsTheTitleCannotBeSent() {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());
        Map<String, Object> saved = matrices.save(qaStaff, id(draft), topic(draft, "Leadership", null));
        jdbc.update("update app_users set position = 'Adviser' where id = ?", manager.getId());
        entities.clear();

        assertThatThrownBy(() -> matrices.submit(qaStaff, id(draft), new TrainingMatrixService.SubmitRequest((Integer) saved.get("version"), "token", approver.getId())))
                .hasMessageContaining("TRAINING_SENIOR_HOLDER_CHANGED");
    }

    @Test
    void aPersonWhoComesBackToTheTitleContinuesTheirOwnMatrix() {
        Map<String, Object> first = makeEffective(matrices.createSeniorMatrix(qaStaff, manager.getId()), "Leadership");
        UserAccount successor = fixture.holding(fixture.user(department), title);
        makeEffective(matrices.createSeniorMatrix(qaStaff, successor.getId()), "Leadership");

        Map<String, Object> again = matrices.createSeniorMatrix(qaStaff, manager.getId());

        assertThat(again.get("matrixId")).isEqualTo(first.get("matrixId"));
        assertThat(again.get("versionNo")).isEqualTo(2);
        assertThat(again.get("status")).isEqualTo("DRAFT");
    }

    /** The matrix of the person is not a Work Position anyone can be given, and it adds no column to the matrix of the department. */
    @Test
    void theHiddenPositionStaysOutOfTheDepartment() {
        Map<String, Object> draft = matrices.createSeniorMatrix(qaStaff, manager.getId());
        UUID hidden = column(draft);

        Map<String, Object> ofDepartment = matrices.createMatrix(head, department);

        assertThat(list(ofDepartment, "positions")).extracting(p -> p.get("id")).containsExactly(staff);
        assertThat(String.valueOf(matrices.positionsPage(head, null, department, null, 1, 100))).contains(staff.toString()).doesNotContain(hidden.toString());
        assertThat(String.valueOf(matrices.allPositions(head))).doesNotContain(hidden.toString());
    }

    /** A person given one of the sample profiles can open the Training screens it is for, without also needing another profile (found in the browser run of 2026-12-11). */
    @Test
    void everySampleProfileThatViewsTrainingOpensTheModule() {
        List<String> shut = jdbc.queryForList("""
            select r.code from roles r join access_profile_permission_sets ap on ap.access_profile_id = r.id join permission_sets s on s.id = ap.permission_set_id
             where s.code = 'TRAINING_VIEW' and r.code like 'TRN%'
               and not exists (select 1 from access_profile_permission_sets a2 join permission_set_items i on i.permission_set_id = a2.permission_set_id
                                 join permissions p on p.id = i.permission_id where a2.access_profile_id = r.id and p.code = 'training.module.view')
             order by r.code
            """, String.class);
        assertThat(shut).isEmpty();
    }
}
