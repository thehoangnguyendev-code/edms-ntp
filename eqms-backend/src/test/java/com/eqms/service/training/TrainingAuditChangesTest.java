package com.eqms.service.training;

import static org.assertj.core.api.Assertions.assertThat;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * DEF-C1-01 (Training E2E 2026-12-15): the Audit Trail of Training must show only what really changed -- no line with nothing on both sides
 * and no line whose old and new value are the same (owner rule: no unchanged, empty or repeated information).
 */
class TrainingAuditChangesTest {

    @Test
    void dropsLinesEmptyOnBothSidesAndLinesThatDidNotChange() {
        List<AuditTrailChangeResponse> real = TrainingStore.realChanges(List.of(
                TrainingStore.change("Participant", null, "Trainee Test 2"),
                TrainingStore.change("Part", null, null),
                TrainingStore.change("Score", "30.00%", "20.00%"),
                TrainingStore.change("Pass Mark", "70%", "70%"),
                TrainingStore.change("Result", "Not qualified", "Not qualified"),
                TrainingStore.change("Remarks", " ", "")));

        assertThat(real).extracting(AuditTrailChangeResponse::field).containsExactly("Participant", "Score");
    }

    @Test
    void keepsAChangeFromNothingToAValueAndFromAValueToNothing() {
        List<AuditTrailChangeResponse> real = TrainingStore.realChanges(List.of(
                TrainingStore.change("Venue", null, "Room 2"),
                TrainingStore.change("Trainer", "A. Nguyen", null)));

        assertThat(real).hasSize(2);
    }

    @Test
    void nullListStaysNull() {
        assertThat(TrainingStore.realChanges(null)).isNull();
    }
}
