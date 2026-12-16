package com.eqms.service.training;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;

/** Rules of Training Management that need no record to be read (open points of 2026-12-16). */
final class TrainingRules {
    private TrainingRules() {
    }

    /**
     * A person whose account is suspended is not written as present on a session from the day of the suspension on (SOP.0003 5.3.7: who did not attend is Absent). A session held before
     * that day may still be recorded afterwards. When the day of the suspension is not known, it is refused.
     */
    static boolean presenceRefused(boolean suspended, LocalDate suspendedOn, LocalDate sessionDay) {
        return suspended && (suspendedOn == null || sessionDay == null || !sessionDay.isBefore(suspendedOn));
    }

    /** A session on a day that has passed is a late entry: it is accepted with the reason why (SOP.0003 5.3.4: the list is prepared and told before the training). */
    static void requirePastDateReason(LocalDate date, String reason, LocalDate today) {
        if (date != null && date.isBefore(today) && (reason == null || reason.isBlank())) throw new IllegalArgumentException("TRAINING_PAST_DATE_REASON_REQUIRED");
    }

    /** A checklist in parts: a part that was failed and not passed since keeps the person failed, whatever another part gave (SOP.0003 5.3.7: who fails is trained again). */
    static String overallResult(String result, List<String> otherPartsStillFailed) {
        return otherPartsStillFailed.isEmpty() ? result : "FAILED";
    }

    /**
     * The years whose annual requirement is to be asked for today (SOP.0003 5.3.2: approved before the due day of the year before). From thirty days before the due day the next year is
     * asked; once a due day has passed the year it was for is asked until that year is over.
     */
    static List<Integer> requirementYearsToAsk(LocalDate today, int month, int day) {
        List<Integer> years = new ArrayList<>();
        LocalDate due = dueIn(today.getYear(), month, day);
        LocalDate passed = today.isAfter(due) ? due : dueIn(today.getYear() - 1, month, day);
        int late = passed.getYear() + 1;
        if (late >= today.getYear()) years.add(late);
        if (!today.isAfter(due) && !today.isBefore(due.minusDays(30))) years.add(due.getYear() + 1);
        return years;
    }

    static LocalDate dueIn(int year, int month, int day) {
        return LocalDate.of(year, month, Math.min(day, YearMonth.of(year, month).lengthOfMonth()));
    }
}
