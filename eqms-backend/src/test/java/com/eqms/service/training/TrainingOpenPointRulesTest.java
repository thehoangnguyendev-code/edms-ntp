package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Open points 3-17 of the Training test round (owner 2026-12-16). */
class TrainingOpenPointRulesTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 16);

    @Test
    void aSuspendedPersonIsNotMarkedPresentOnASessionFromTheSuspensionOn() {
        LocalDate suspended = LocalDate.of(2026, 12, 10);
        assertTrue(TrainingRules.presenceRefused(true, suspended, LocalDate.of(2026, 12, 10)));
        assertTrue(TrainingRules.presenceRefused(true, suspended, LocalDate.of(2026, 12, 15)));
        // a session held before the suspension may still be written down afterwards
        assertFalse(TrainingRules.presenceRefused(true, suspended, LocalDate.of(2026, 12, 9)));
        assertFalse(TrainingRules.presenceRefused(false, null, TODAY));
        // suspended and nobody knows since when: refused
        assertTrue(TrainingRules.presenceRefused(true, null, LocalDate.of(2026, 1, 1)));
    }

    @Test
    void aDayThatHasPassedNeedsAReason() {
        assertThrows(IllegalArgumentException.class, () -> TrainingRules.requirePastDateReason(TODAY.minusDays(1), "  ", TODAY));
        assertThrows(IllegalArgumentException.class, () -> TrainingRules.requirePastDateReason(TODAY.minusDays(1), null, TODAY));
        assertDoesNotThrow(() -> TrainingRules.requirePastDateReason(TODAY.minusDays(1), "Held on paper", TODAY));
        assertDoesNotThrow(() -> TrainingRules.requirePastDateReason(TODAY, null, TODAY));
        assertDoesNotThrow(() -> TrainingRules.requirePastDateReason(null, null, TODAY));
    }

    @Test
    void aPartThatWasFailedIsNotClearedByAnotherPart() {
        assertEquals("FAILED", TrainingRules.overallResult("PASSED", List.of("Part A")));
        assertEquals("PASSED", TrainingRules.overallResult("PASSED", List.of()));
        assertEquals("FAILED", TrainingRules.overallResult("FAILED", List.of()));
    }

    @Test
    void theAnnualRequirementIsAskedBeforeItsDayAndKeptAskedAfterIt() {
        // 30 days before 31/12 and on the day: the next year
        assertEquals(List.of(2026, 2027), TrainingRules.requirementYearsToAsk(LocalDate.of(2026, 12, 16), 12, 31));
        // before the window only the year that is running and still has none
        assertEquals(List.of(2026), TrainingRules.requirementYearsToAsk(LocalDate.of(2026, 3, 2), 12, 31));
        assertEquals(List.of(2027), TrainingRules.requirementYearsToAsk(LocalDate.of(2027, 1, 4), 12, 31));
        // a due day earlier in the year: after it, next year's requirement is late
        assertEquals(List.of(2027), TrainingRules.requirementYearsToAsk(LocalDate.of(2026, 12, 1), 11, 30));
    }
}
