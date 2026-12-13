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
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Owner 2026-12-13: the matrix of a department is made, edited and upgraded only by that department; it goes Draft, Pending Review, Effective with a signed rejection; the list offers only
 * what the person may do; the tick of the account decides who is senior management.
 */
@SpringBootTest
@Transactional
class TrainingMatrixAccessTest {

    @Autowired private TrainingMatrixService matrices;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private EntityManager entities;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private TrainingFlowFixture fixture;
    private UUID department, other;
    private UserAccount preparer, colleague, stranger, reviewer, otherReviewer;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        other = fixture.department();
        fixture.position(department, false);
        fixture.position(other, false);
        preparer = fixture.user(department, "training.matrix.manage", "training.matrix.view", "training.approval.designate");
        colleague = fixture.user(department, "training.matrix.manage", "training.matrix.view", "training.approval.designate");
        // may read every department, still cannot change the matrix of another one
        stranger = fixture.user(other, "training.matrix.manage", "training.matrix.view", "training.approval.designate", "training.scope.view_all", "training.scope.all");
        reviewer = fixture.user(department, "training.matrix.approve", "training.matrix.view");
        otherReviewer = fixture.user(department, "training.matrix.approve", "training.matrix.view");
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private Map<String, Object> filled(Map<String, Object> draft) {
        UUID position = (UUID) ((Map<?, ?>) ((List<?>) draft.get("positions")).getFirst()).get("id");
        return matrices.save(preparer, (UUID) draft.get("id"), new TrainingMatrixService.SaveRequest((Integer) draft.get("version"), "first",
                List.of(new TrainingMatrixService.RowRequest("DEPARTMENT_GENERAL", "Hygiene", null, false, null, List.of(position), false, false, null, null))));
    }

    private Map<?, ?> row(UserAccount who, UUID matrixId) {
        return ((List<Map<String, Object>>) matrices.matrices(who, null, null, "code", "asc", 1, 100).get("data")).stream().filter(m -> matrixId.equals(m.get("id"))).findFirst().orElseThrow();
    }

    private Map<?, ?> actions(UserAccount who, UUID matrixId) {
        return (Map<?, ?>) row(who, matrixId).get("actions");
    }

    @Test
    void theDepartmentOfTheNewMatrixIsTheDepartmentOfThePerson() {
        Map<String, Object> draft = matrices.createMatrix(preparer, null);

        assertThat(draft.get("departmentId")).isEqualTo(department);
        assertThatThrownBy(() -> matrices.createMatrix(stranger, department)).isInstanceOf(SecurityException.class);
    }

    @Test
    void anotherDepartmentCannotEditSendOrUpgrade() {
        Map<String, Object> draft = filled(matrices.createMatrix(preparer, null));
        UUID version = (UUID) draft.get("id");
        UUID matrix = (UUID) draft.get("matrixId");

        assertThatThrownBy(() -> matrices.save(stranger, version, new TrainingMatrixService.SaveRequest((Integer) draft.get("version"), "x", List.of()))).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> matrices.submit(stranger, version, new TrainingMatrixService.SubmitRequest((Integer) draft.get("version"), "token", reviewer.getId())))
                .isInstanceOfAny(SecurityException.class, org.springframework.security.access.AccessDeniedException.class, org.springframework.web.server.ResponseStatusException.class);
        assertThatThrownBy(() -> matrices.upgrade(stranger, matrix)).isInstanceOf(SecurityException.class);
        assertThat(actions(stranger, matrix).get("edit")).isEqualTo(false);
        assertThat(actions(stranger, matrix).get("upgrade")).isEqualTo(false);
    }

    @Test
    void theListOffersWhatThePersonMayDoAtEachStatus() {
        Map<String, Object> draft = filled(matrices.createMatrix(preparer, null));
        UUID version = (UUID) draft.get("id");
        UUID matrix = (UUID) draft.get("matrixId");
        assertThat(actions(preparer, matrix).get("edit")).isEqualTo(true);
        assertThat(actions(colleague, matrix).get("edit")).isEqualTo(false);
        assertThat(actions(preparer, matrix).get("review")).isEqualTo(false);

        Map<String, Object> sent = matrices.submit(preparer, version, new TrainingMatrixService.SubmitRequest((Integer) draft.get("version"), "token", reviewer.getId()));
        entities.flush();
        assertThat(actions(preparer, matrix).get("edit")).isEqualTo(false);
        assertThat(actions(reviewer, matrix).get("review")).isEqualTo(true);
        assertThat(actions(otherReviewer, matrix).get("review")).isEqualTo(false);
        assertThatThrownBy(() -> matrices.approve(otherReviewer, version, new TrainingMatrixService.SignRequest((Integer) sent.get("version"), "token")))
                .isInstanceOfAny(SecurityException.class, org.springframework.security.access.AccessDeniedException.class, org.springframework.web.server.ResponseStatusException.class);

        matrices.approve(reviewer, version, new TrainingMatrixService.SignRequest((Integer) sent.get("version"), "token"));
        assertThat(actions(preparer, matrix).get("upgrade")).isEqualTo(true);
        assertThat(actions(colleague, matrix).get("upgrade")).isEqualTo(true);
        assertThat(actions(reviewer, matrix).get("upgrade")).isEqualTo(false);
        assertThat(actions(reviewer, matrix).get("review")).isEqualTo(false);

        Map<String, Object> next = matrices.upgrade(colleague, matrix);
        assertThat(next.get("status")).isEqualTo("DRAFT");
        assertThat(actions(colleague, matrix).get("edit")).isEqualTo(true);
        assertThat(actions(preparer, matrix).get("upgrade")).isEqualTo(false);
    }

    @Test
    void aRejectionNeedsASignature() {
        Map<String, Object> draft = filled(matrices.createMatrix(preparer, null));
        UUID version = (UUID) draft.get("id");
        Map<String, Object> sent = matrices.submit(preparer, version, new TrainingMatrixService.SubmitRequest((Integer) draft.get("version"), "token", reviewer.getId()));
        Integer at = (Integer) sent.get("version");

        assertThatThrownBy(() -> matrices.reject(reviewer, version, new TrainingMatrixService.RejectRequest(at, "wrong column", null))).hasMessageContaining("TRAINING_SIGNATURE_REQUIRED");

        Map<String, Object> back = matrices.reject(reviewer, version, new TrainingMatrixService.RejectRequest(at, "wrong column", "token"));
        assertThat(back.get("status")).isEqualTo("DRAFT");
        verify(signatures).createEntitySignature(anyString(), any(), anyString(), any(), anyString(), org.mockito.ArgumentMatchers.eq("TRAINING_MATRIX_REJECTED"), anyString(), any(), any(), any());
    }

    @Test
    void onlyATickedAccountIsOfferedForTheSeniorMatrix() {
        UserAccount senior = fixture.user(department, "training.matrix.manage", "training.matrix.manage_senior", "training.matrix.view");
        UserAccount manager = fixture.holding(fixture.user(department), fixture.jobTitle(department, true));
        assertThat(String.valueOf(matrices.seniorCandidates(senior, null, 1, 100).get("data"))).contains(manager.getFullName());

        jdbc.update("update app_users set senior_management = false where id = ?", manager.getId());
        entities.clear();

        assertThat(String.valueOf(matrices.seniorCandidates(senior, null, 1, 100).get("data"))).doesNotContain(manager.getFullName());
        assertThatThrownBy(() -> matrices.createSeniorMatrix(senior, manager.getId())).hasMessageContaining("TRAINING_MATRIX_PERSON_INVALID");
    }
}
