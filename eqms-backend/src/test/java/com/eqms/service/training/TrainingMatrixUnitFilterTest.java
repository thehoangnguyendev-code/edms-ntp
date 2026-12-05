package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Owner 2026-12-04, option 5A (SOP.0003 5.1.1): the rows of a matrix version can be filtered by training unit, but never those of a DRAFT, which is edited and saved as a whole. */
class TrainingMatrixUnitFilterTest {

    @Test
    void aReadVersionIsFilteredByAKnownUnit() {
        Map<String, Object> effective = Map.of("status", "EFFECTIVE");
        assertThat(TrainingMatrixService.appliedUnit("HR", effective)).isEqualTo("HR");
        assertThat(TrainingMatrixService.appliedUnit("NONE", effective)).isEqualTo("NONE");
        assertThat(TrainingMatrixService.appliedUnit("x' or 1=1", effective)).isNull();
        assertThat(TrainingMatrixService.appliedUnit(null, effective)).isNull();
    }

    @Test
    void aDraftAlwaysComesWithEveryRowSoASaveCannotLoseRows() {
        assertThat(TrainingMatrixService.appliedUnit("QA", Map.of("status", "DRAFT"))).isNull();
    }
}
