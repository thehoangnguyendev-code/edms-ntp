package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/** C3 (2026-12-15), TC-TR-0501/1115: the date on the paper attendance print is dd/MM/yyyy like every date the person reads, never the ISO text of the column. */
class TrainingPaperPrintDateTest {
    @Test
    void aDateColumnIsPrintedAsDayMonthYear() {
        assertThat(TrainingPaperService.dateOf(java.sql.Date.valueOf(LocalDate.of(2026, 12, 15)))).isEqualTo("15/12/2026");
        assertThat(TrainingPaperService.dateOf(LocalDate.of(2026, 1, 5))).isEqualTo("05/01/2026");
        assertThat(TrainingPaperService.dateOf(null)).isEmpty();
    }
}
