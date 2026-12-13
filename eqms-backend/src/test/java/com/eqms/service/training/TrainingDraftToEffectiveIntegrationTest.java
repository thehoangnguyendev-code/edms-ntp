package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.ElectronicSignatureService;
import com.eqms.service.SignatureTokenConsumptionService;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/** Owner 2026-12-11: a matrix is Draft, Pending Review, Effective. Submitting goes straight to the person who decides it. The requirement has its own test since 2026-12-13. */
@SpringBootTest
@Transactional
class TrainingDraftToEffectiveIntegrationTest {

    @Autowired private TrainingMatrixService matrices;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private TrainingFlowFixture fixture;
    private UUID department, position;
    private UserAccount preparer, approver;

    @BeforeEach
    void setUp() {
        fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        position = fixture.position(department, false);
        preparer = fixture.user(department, "training.matrix.manage", "training.matrix.view", "training.approval.designate");
        approver = fixture.user(department, "training.matrix.approve", "training.matrix.view");
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        // a real row, because the records keep the id of the signature
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private int pending(UUID object, String step) {
        return jdbc.queryForObject("select count(*) from training_approval_assignments where object_id=? and step_code=? and status='PENDING'", Integer.class, object, step);
    }

    @Test
    void aMatrixGoesFromDraftToPendingReviewToEffective() {
        Map<String, Object> draft = matrices.createMatrix(preparer, department);
        UUID id = (UUID) draft.get("id");
        draft = matrices.save(preparer, id, new TrainingMatrixService.SaveRequest((Integer) draft.get("version"), "first",
                List.of(new TrainingMatrixService.RowRequest("FACTORY_GENERAL", "Hygiene", null, false, null, List.of(position), false, false, null))));

        Map<String, Object> sent = matrices.submit(preparer, id, new TrainingMatrixService.SubmitRequest((Integer) draft.get("version"), "token", approver.getId()));
        assertThat(sent.get("status")).isEqualTo("PENDING_REVIEW");
        assertThat(pending(id, "MATRIX_APPROVE")).isEqualTo(1);

        Map<String, Object> done = matrices.approve(approver, id, new TrainingMatrixService.SignRequest((Integer) sent.get("version"), "token"));
        assertThat(done.get("status")).isEqualTo("EFFECTIVE");
    }

    @Test
    void aRejectedMatrixGoesBackToDraft() {
        Map<String, Object> draft = matrices.createMatrix(preparer, department);
        UUID id = (UUID) draft.get("id");
        draft = matrices.save(preparer, id, new TrainingMatrixService.SaveRequest((Integer) draft.get("version"), "first",
                List.of(new TrainingMatrixService.RowRequest("FACTORY_GENERAL", "Hygiene", null, false, null, List.of(position), false, false, null))));
        Map<String, Object> sent = matrices.submit(preparer, id, new TrainingMatrixService.SubmitRequest((Integer) draft.get("version"), "token", approver.getId()));

        Map<String, Object> back = matrices.reject(approver, id, new TrainingMatrixService.RejectRequest((Integer) sent.get("version"), "wrong column", "token"));

        assertThat(back.get("status")).isEqualTo("DRAFT");
        assertThat(pending(id, "MATRIX_APPROVE")).isZero();
    }

    @Test
    void theMatrixHasNoSeparateApprovalStatus() {
        assertThat(jdbc.queryForList("select distinct from_status from workflow_action_policies where object_type='TRAINING_MATRIX_VERSION' and action_code in ('APPROVE','REJECT')", String.class))
                .containsExactly("PENDING_REVIEW");
    }
}
