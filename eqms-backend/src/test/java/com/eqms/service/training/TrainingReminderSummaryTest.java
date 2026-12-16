package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Owner 2026-12-16: one notice of a kind per person and period, naming every training; before, only the first training was told and the others were dropped by the key. */
class TrainingReminderSummaryTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final UserAccountRepository users = mock(UserAccountRepository.class);
    private final TrainingNotifier notifier = mock(TrainingNotifier.class);
    private final TrainingReminderScheduler scheduler = new TrainingReminderScheduler(jdbc, users, notifier, null, null, null, null, null, null);
    private final LocalDate today = LocalDate.of(2026, 12, 16);
    private final UUID person = UUID.randomUUID();
    private final UserAccount account = mock(UserAccount.class);

    private record Sent(String message, String objectType, UUID objectId, String key) {}

    private Sent theOnlyNotice(String event) {
        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> type = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<UUID> id = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> key = ArgumentCaptor.forClass(String.class);
        verify(notifier).sendKeyed(eq(event), eq(account), isNull(), anyString(), message.capture(), type.capture(), id.capture(), key.capture(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        return new Sent(message.getValue(), type.getValue(), id.getValue(), key.getValue());
    }

    /** The notice to a learner carries its Vietnamese sentences. */
    private Sent theOnlyKeyedNotice(String event) {
        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> type = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<UUID> id = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> key = ArgumentCaptor.forClass(String.class);
        verify(notifier).sendKeyed(eq(event), eq(account), isNull(), anyString(), message.capture(), type.capture(), id.capture(), key.capture(), isNull(), isNull(), org.mockito.ArgumentMatchers.argThat(m -> m.get("localMessage").startsWith("2 khóa")));
        return new Sent(message.getValue(), type.getValue(), id.getValue(), key.getValue());
    }

    private Map<String, Object> training(UUID id, String number, String due, String personColumn) {
        when(users.findById(person)).thenReturn(Optional.of(account));
        return Map.of("id", id, "training_number", number, "training_topics", "Topic of " + number, "due_date", java.sql.Date.valueOf(due), personColumn, person);
    }

    private void rows(String sqlPart, List<Map<String, Object>> rows) {
        when(jdbc.queryForList(contains(sqlPart), any(Object[].class))).thenReturn(rows);
    }

    @Test
    void overdueNamesEveryTrainingOfTheOrganizerInOneNotice() {
        rows("status in ('PLANNED'", List.of(training(UUID.randomUUID(), "TRN-2", "2026-12-10", "created_by"), training(UUID.randomUUID(), "TRN-1", "2026-12-01", "created_by")));
        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "overdue", today);
        assertThat(sent).isEqualTo(1);
        Sent notice = theOnlyNotice("TRAINING_OVERDUE");
        assertThat(notice.message()).startsWith("2 trainings are past their due date and not completed: TRN-1 (due 01/12/2026); TRN-2 (due 10/12/2026).");
        assertThat(notice.objectType()).isEqualTo("TRAINING_ACTIVITY_LIST");
        assertThat(notice.objectId()).isNull();
        assertThat(notice.key()).isEqualTo("overdue:2026-W51");
        assertThat(TrainingNotifier.path(notice.objectType(), null)).isEqualTo("/training-management/activities");
    }

    @Test
    void overdueWithOneTrainingReadsAndOpensAsBefore() {
        UUID activity = UUID.randomUUID();
        rows("status in ('PLANNED'", List.of(training(activity, "TRN-1", "2026-12-01", "created_by")));
        ReflectionTestUtils.invokeMethod(scheduler, "overdue", today);
        Sent notice = theOnlyNotice("TRAINING_OVERDUE");
        assertThat(notice.message()).isEqualTo("The training TRN-1 (Topic of TRN-1) was due on 01/12/2026 and is not completed.");
        assertThat(notice.objectType()).isEqualTo("TRAINING_ACTIVITY");
        assertThat(notice.objectId()).isEqualTo(activity);
    }

    @Test
    void aLongListSaysHowManyAreNotShown() {
        List<Map<String, Object>> many = new ArrayList<>();
        for (int i = 1; i <= 23; i++) many.add(training(UUID.randomUUID(), String.format("TRN-%02d", i), "2026-12-01", "created_by"));
        rows("status in ('PLANNED'", many);
        ReflectionTestUtils.invokeMethod(scheduler, "overdue", today);
        Sent notice = theOnlyNotice("TRAINING_OVERDUE");
        assertThat(notice.message()).startsWith("23 trainings ").contains("TRN-20 (due 01/12/2026); and 3 more.").doesNotContain("TRN-21");
    }

    @Test
    void dueSoonTellsALearnerOfAllTheTrainingsAndOpensTheirTasks() {
        rows("a.due_date between", List.of(training(UUID.randomUUID(), "TRN-1", "2026-12-17", "person_user_id"), training(UUID.randomUUID(), "TRN-2", "2026-12-18", "person_user_id")));
        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "dueSoon", today);
        assertThat(sent).isEqualTo(1);
        Sent notice = theOnlyKeyedNotice("TRAINING_DUE_SOON");
        assertThat(notice.message()).isEqualTo("2 trainings are due soon: TRN-1 (due 17/12/2026); TRN-2 (due 18/12/2026).");
        assertThat(notice.objectId()).isNull();
        assertThat(TrainingNotifier.path(notice.objectType(), null)).isEqualTo("/training-management/my-training/tasks");
        assertThat(notice.key()).isEqualTo("due-soon:2026-12-16");
    }

    @Test
    void makeUpNamesEveryTrainingWithItsNumberOfAbsentPeople() {
        when(jdbc.queryForMap(contains("makeup_reminder_days"))).thenReturn(Map.of("d", 14));
        when(users.findById(person)).thenReturn(Optional.of(account));
        rows("a.created_by, count(*) as people", List.of(
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-1", "due_date", java.sql.Date.valueOf("2026-11-01"), "created_by", person, "people", 2L),
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-2", "due_date", java.sql.Date.valueOf("2026-11-05"), "created_by", person, "people", 1L)));
        rows("d.department_head_id as head_id", List.of());
        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "makeupReminders", today);
        assertThat(sent).isEqualTo(1);
        Sent notice = theOnlyNotice("TRAINING_MAKEUP_PENDING");
        assertThat(notice.message()).contains("TRN-1 (due 01/11/2026): 2 person(s); TRN-2 (due 05/11/2026): 1 person(s)").contains("no make-up training lists them yet");
        assertThat(notice.objectType()).isEqualTo("TRAINING_ACTIVITY_LIST");
    }

    @Test
    void theHeadGetsOneNoticeWithThePeopleOfEveryTraining() {
        when(users.findById(person)).thenReturn(Optional.of(account));
        rows("d.department_head_id as head_id", List.of(
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-1", "due_date", java.sql.Date.valueOf("2026-11-01"), "head_id", person, "department", "QC", "names", "Person A", "people", 1L),
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-2", "due_date", java.sql.Date.valueOf("2026-11-05"), "head_id", person, "department", "QA", "names", "Person B, Person C", "people", 2L)));
        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "makeupRemindersToHeads", 14, today, "2026-W51");
        assertThat(sent).isEqualTo(1);
        Sent notice = theOnlyNotice("TRAINING_MAKEUP_PENDING_HEAD");
        assertThat(notice.message()).contains("TRN-1 (due 01/11/2026, QC): Person A; TRN-2 (due 05/11/2026, QA): Person B, Person C").contains("SOP.0003 5.1");
        assertThat(notice.key()).isEqualTo("makeup-pending-head:2026-W51:" + person);
    }

    @Test
    void theQaListRemindersAreSummariesToo() {
        rows("s.scheduled_on = ?", List.of(training(UUID.randomUUID(), "TRN-1", "2026-12-20", "created_by"), training(UUID.randomUUID(), "TRN-2", "2026-12-20", "created_by")));
        rows("attendance_sent_at is null", List.of(
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-3", "training_topics", "T3", "created_by", person, "held_on", java.sql.Date.valueOf("2026-12-01")),
                Map.of("id", UUID.randomUUID(), "training_number", "TRN-4", "training_topics", "T4", "created_by", person, "held_on", java.sql.Date.valueOf("2026-12-02"))));
        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "qaListReminders", today);
        assertThat(sent).isEqualTo(2);
        assertThat(theOnlyNotice("TRAINING_QA_LIST_TODAY").message()).contains("TRN-1; TRN-2").contains("SOP.0003 5.3.6");
        assertThat(theOnlyNotice("TRAINING_QA_LIST_LATE").message()).contains("TRN-3 (due to QA on 01/12/2026); TRN-4 (due to QA on 02/12/2026)");
    }
}
