package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** A notice of one line of a Distribution List opens the screen of that line; the earlier key (and the weekly reminder of a department) still opens the list. */
class TrainingNotifierPathTest {

    @Test
    void aLineOpensItsOwnScreen() {
        UUID line = UUID.randomUUID();
        assertThat(TrainingNotifier.path(TrainingNotifier.IMPACT_LINE, line)).isEqualTo("/training-management/document-impact-assessment/" + line);
    }

    @Test
    void theEarlierKeyStillOpensTheList() {
        assertThat(TrainingNotifier.path("TRAINING_DOCUMENT_IMPACT_ASSESSMENT", UUID.randomUUID())).isEqualTo("/training-management/document-impact-assessment");
    }
}
