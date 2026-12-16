package com.eqms.controller.training;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;

/** TRAINING-OPEN-QUESTIONS-2026-12-16, Q8: every downloaded file carries the time of the export. */
class TrainingDownloadNameAdviceTest {

    private static final LocalDateTime AT = LocalDateTime.of(2026, 12, 16, 9, 5);

    private static String stamped(String name) {
        return TrainingDownloadNameAdvice.stamped(name, AT);
    }

    @Test
    void theTimeIsPutBeforeTheExtension() {
        assertThat(stamped("APD.0011.02_TM-QA_v9.docx")).isEqualTo("APD.0011.02_TM-QA_v9_16122026_0905.docx");
        assertThat(stamped("TRN-QA-26-2150a-P1.pdf")).isEqualTo("TRN-QA-26-2150a-P1_16122026_0905.pdf");
    }

    @Test
    void theDayTheNameAlreadyEndsWithIsNotWrittenTwice() {
        assertThat(stamped("APD.0014.02_E-01_Trainee_20261216.pdf")).isEqualTo("APD.0014.02_E-01_Trainee_16122026_0905.pdf");
    }

    @Test
    void aNameThatAlreadyCarriesTheTimeIsKept() {
        assertThat(stamped("Training-Compliance-Summary_QA_16122026_0037.pdf")).isEqualTo("Training-Compliance-Summary_QA_16122026_0037.pdf");
    }
}
