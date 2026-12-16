package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** The audit comment of a corrected attendance names the attendance it replaces (not the way of signing). */
class TrainingAttendanceCorrectionCommentTest {

    @Test
    void commentShowsThePreviousAttendanceState() {
        assertThat(TrainingActivityService.attendanceCorrectionComment("Trainee Test 2", "ATTENDED", "typo"))
                .isEqualTo("Trainee Test 2 (was ATTENDED): typo");
    }
}
