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

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/** Owner 2026-12-11: only the person who made a draft may change and send it; Training Administration can hand it to another preparer, with a reason. */
@SpringBootTest
@Transactional
class TrainingPreparerOnlyIntegrationTest {

    @Autowired private TrainingMatrixService matrices;
    @Autowired private TrainingRequirementService requirements;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;

    @MockitoBean private SignatureTokenConsumptionService tokens;
    @MockitoBean private ElectronicSignatureService signatures;

    private UUID department, position;
    private UserAccount maker, colleague, trainingAdmin, approver;

    @BeforeEach
    void setUp() {
        TrainingFlowFixture fixture = new TrainingFlowFixture(jdbc, users);
        department = fixture.department();
        position = fixture.position(department, false);
        String[] prepares = {"training.matrix.manage", "training.matrix.view", "training.requirement.prepare", "training.requirement.view", "training.approval.designate"};
        maker = fixture.user(department, prepares);
        colleague = fixture.user(department, prepares);
        trainingAdmin = fixture.user(department, "training.admin.manage", "training.matrix.view", "training.requirement.view");
        approver = fixture.user(department, "training.matrix.approve", "training.matrix.manage", "training.matrix.view", "training.requirement.approve", "training.requirement.view");
        when(tokens.requireAndConsume(anyString(), any())).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(anyString(), any(), anyString(), any(), anyString(), anyString(), anyString(), any(), any(), any())).thenAnswer(call -> {
            ElectronicSignature signature = new ElectronicSignature();
            signature.setId(UUID.randomUUID());
            return signature;
        });
    }

    private TrainingMatrixService.SaveRequest rows(Object version) {
        return new TrainingMatrixService.SaveRequest((Integer) version, "change",
                List.of(new TrainingMatrixService.RowRequest("FACTORY_GENERAL", "Hygiene", null, false, null, List.of(position), false, false, null)));
    }

    @Test
    void aColleagueWithTheSamePermissionCannotChangeOrSendTheDraft() {
        Map<String, Object> draft = matrices.createMatrix(maker, department);
        UUID id = (UUID) draft.get("id");

        assertThatThrownBy(() -> matrices.save(colleague, id, rows(draft.get("version")))).hasMessageContaining("TRAINING_NOT_PREPARER");
        assertThat(capabilities(matrices.version(colleague, id))).containsEntry("edit", false).containsEntry("submit", false);

        Map<String, Object> saved = matrices.save(maker, id, rows(draft.get("version")));
        assertThatThrownBy(() -> matrices.submit(colleague, id, new TrainingMatrixService.SubmitRequest((Integer) saved.get("version"), "token", approver.getId())))
                .isInstanceOf(RuntimeException.class);
    }

    @Test
    void trainingAdministrationHandsTheDraftOverAndTheFormerPreparerCannotApproveIt() {
        // the maker also holds the approve right here, to show that having made the draft still keeps them out
        Map<String, Object> draft = matrices.createMatrix(approver, department);
        UUID id = (UUID) draft.get("id");

        assertThatThrownBy(() -> matrices.transfer(colleague, id, new TrainingMatrixService.TransferRequest((Integer) draft.get("version"), colleague.getId(), "left")))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> matrices.transfer(trainingAdmin, id, new TrainingMatrixService.TransferRequest((Integer) draft.get("version"), colleague.getId(), " ")))
                .hasMessageContaining("TRAINING_REASON_REQUIRED");

        Map<String, Object> moved = matrices.transfer(trainingAdmin, id, new TrainingMatrixService.TransferRequest((Integer) draft.get("version"), colleague.getId(), "changed job"));
        assertThat(moved.get("preparedBy")).isEqualTo(colleague.getId());
        assertThatThrownBy(() -> matrices.save(approver, id, rows(moved.get("version")))).hasMessageContaining("TRAINING_NOT_PREPARER");

        Map<String, Object> saved = matrices.save(colleague, id, rows(moved.get("version")));
        assertThatThrownBy(() -> matrices.submit(colleague, id, new TrainingMatrixService.SubmitRequest((Integer) saved.get("version"), "token", approver.getId())))
                .hasMessageContaining("TRAINING_APPROVER_NOT_ELIGIBLE");
    }

    @Test
    void aRequirementFollowsTheSameRule() {
        int year = LocalDate.now().getYear() + 1;
        Map<String, Object> draft = requirements.create(maker, new TrainingRequirementService.CreateRequest(year, "ANNUAL", null, null));
        UUID id = (UUID) draft.get("id");
        var lines = List.of(new TrainingRequirementService.LineRequest(LocalDate.of(year, 3, 1), "Hygiene", null));

        assertThatThrownBy(() -> requirements.save(colleague, id, new TrainingRequirementService.SaveRequest((Integer) draft.get("version"), null, lines)))
                .hasMessageContaining("TRAINING_NOT_PREPARER");

        Map<String, Object> moved = requirements.transfer(trainingAdmin, id, new TrainingRequirementService.TransferRequest((Integer) draft.get("version"), colleague.getId(), "leave"));
        Map<String, Object> saved = requirements.save(colleague, id, new TrainingRequirementService.SaveRequest((Integer) moved.get("version"), null, lines));
        assertThat(((Number) saved.get("version")).intValue()).isGreaterThan((Integer) draft.get("version"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> capabilities(Map<String, Object> version) {
        return (Map<String, Object>) version.get("capabilities");
    }
}
