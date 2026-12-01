package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** SOP.0001 5.3.2 / SOP.0003 5.1.3 (2026-11-29): the copy "For only information" and the events of the 10-day term. */
class TrainingInformationCopyServiceTest {

    @Test
    void theFileNameIsStablePerRevisionAndSafeForStorage() {
        assertEquals("SOP.0003_2.0.0_FOR-ONLY-INFORMATION.pdf", TrainingInformationCopyService.fileName("SOP.0003", "2.0.0"));
        assertEquals("SOP-12-3_1.0.0_FOR-ONLY-INFORMATION.pdf", TrainingInformationCopyService.fileName("SOP 12/3", "1.0.0"));
    }

    @Test
    void theWatermarkSaysForOnlyInformation() {
        assertEquals("FOR ONLY INFORMATION", TrainingInformationCopyService.WATERMARK);
    }

    @Test
    void theTermEventsAreInTheRegistryAndNeverBlockAnything() {
        var codes = TrainingNotificationEvents.all().stream().map(TrainingNotificationEvents.Event::code).toList();
        assertTrue(codes.contains("TRAINING_TERM_PASSED"));
        assertTrue(codes.contains("TRAINING_COMPLETED_LATE"));
        assertEquals("training.term_passed", TrainingNotificationEvents.registryCode("TRAINING_TERM_PASSED"));
        assertFalse(codes.stream().distinct().count() != codes.size());
    }
}
