package com.eqms.service.training;

import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/**
 * C3 (2026-12-15), TC-TR-1106: the form APD.0011 prints the signature of each approver that is Done, by the {@code signatureId} of the assignment. The list of assignments that the
 * matrix version carries must therefore hold that column; without it the printed form showed the preparer only, though two approvers had signed.
 */
class TrainingApprovalSignatureColumnTest {
    @Test
    void theAssignmentsCarryTheSignatureOfTheOneWhoSigned() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        TrainingApprovalService approvals = new TrainingApprovalService(jdbc, mock(TrainingAccess.class), mock(TrainingStore.class), mock(AuditTrailService.class), mock(UserAccountRepository.class), mock(TrainingNotifier.class));

        approvals.assignments("TRAINING_MATRIX_VERSION", UUID.randomUUID());

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(sql.capture(), org.mockito.ArgumentMatchers.<Object>any(), org.mockito.ArgumentMatchers.<Object>any());
        assertThat(sql.getValue()).contains("signature_id as \"signatureId\"");
    }
}
