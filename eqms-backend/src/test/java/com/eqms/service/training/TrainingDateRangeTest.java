package com.eqms.service.training;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Owner 2026-12-16: a training date with a year outside 2000 .. ten years ahead is a typing mistake and is refused (before, 0001 and 9999 were saved). */
class TrainingDateRangeTest {
    private final LocalDate today = LocalDate.of(2026, 12, 16);

    @Test
    void yearsOutsideTheRangeAreRefused() {
        for (String date : new String[] {"0001-01-01", "1999-12-31", "2037-01-01", "9999-12-31"}) {
            assertThatThrownBy(() -> TrainingActivityService.requireSensibleDate(LocalDate.parse(date), today))
                    .isInstanceOf(IllegalArgumentException.class).hasMessage("TRAINING_DATE_OUT_OF_RANGE");
        }
    }

    @Test
    void theEdgesOfTheRangeAndNoDateAreAccepted() {
        for (String date : new String[] {"2000-01-01", "2026-12-16", "2036-12-31"}) {
            assertThatCode(() -> TrainingActivityService.requireSensibleDate(LocalDate.parse(date), today)).doesNotThrowAnyException();
        }
        assertThatCode(() -> TrainingActivityService.requireSensibleDate(null, today)).doesNotThrowAnyException();
    }
}
