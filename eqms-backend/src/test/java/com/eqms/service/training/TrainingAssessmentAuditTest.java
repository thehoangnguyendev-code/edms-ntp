package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/** Owner 2026-12-16: the score and result of every attempt are written in the Audit Trail, also when they are the same as at the attempt before. */
class TrainingAssessmentAuditTest {
    private final BigDecimal percent = new BigDecimal("45.00");

    private List<AuditTrailChangeResponse> written(Map<String, Object> before, String result) {
        return TrainingStore.realChanges(TrainingActivityService.assessmentChanges(before, percent, result));
    }

    @Test
    void aSameResultAtTheNextAttemptIsStillWritten() {
        assertThat(written(Map.of("percent", new BigDecimal("45.00"), "result", "FAILED"), "FAILED"))
                .extracting(AuditTrailChangeResponse::field, AuditTrailChangeResponse::oldValue, AuditTrailChangeResponse::newValue)
                .containsExactly(tuple("Score", null, "45.00%"), tuple("Result", null, TrainingStore.resultWords("FAILED")));
    }

    @Test
    void aDifferentResultShowsTheOneBefore() {
        assertThat(written(Map.of("percent", new BigDecimal("20.00"), "result", "FAILED"), "PASSED"))
                .extracting(AuditTrailChangeResponse::field, AuditTrailChangeResponse::oldValue)
                .containsExactly(tuple("Score", "20.00%"), tuple("Result", TrainingStore.resultWords("FAILED")));
    }
}
