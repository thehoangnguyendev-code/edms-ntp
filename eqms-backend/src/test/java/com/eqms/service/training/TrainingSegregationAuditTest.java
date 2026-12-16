package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.exception.GlobalExceptionHandler;
import com.eqms.service.WorkflowDeniedAuditService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Owner 2026-12-16: an action refused because the person must be kept apart from the record is written in the Audit Trail. */
class TrainingSegregationAuditTest {
    private final WorkflowDeniedAuditService denied = mock(WorkflowDeniedAuditService.class);
    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final UserAccount actor = mock(UserAccount.class);
    private final UUID activity = UUID.randomUUID();

    private TrainingSegregationException refusal() {
        return new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, "TRAINING_ACTIVITY", "TRN/QC/26-001", activity, "recording their own attendance");
    }

    @Test
    void theRefusalIsRecordedAndAnsweredAsBefore() {
        ReflectionTestUtils.setField(handler, "deniedAudit", denied);
        var answer = handler.handleSegregation(refusal());
        assertThat(answer.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(answer.getBody().error().message()).isEqualTo("TRAINING_SEGREGATION_OF_DUTIES");
        verify(denied).recordDenied(eq(actor), eq("TRAINING_ACTIVITY"), eq("TRN/QC/26-001"), eq(activity), eq("WORKFLOW_ACCESS_DENIED"), isNull(),
                eq("Refused by separation of duties: recording their own attendance."));
    }

    @Test
    void theAnswerIsGivenEvenWhenTheRecordCannotBeWritten() {
        ReflectionTestUtils.setField(handler, "deniedAudit", denied);
        doThrow(new IllegalStateException("database away")).when(denied).recordDenied(any(), any(), any(), any(), any(), any(), any());
        assertThat(handler.handleSegregation(refusal()).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
