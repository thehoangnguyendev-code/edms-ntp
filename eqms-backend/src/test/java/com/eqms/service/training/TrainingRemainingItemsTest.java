package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** TRAINING-REMAINING-2026-12-17: the Head remark on APD.0108 (item 3) and the reminder for a session nobody recorded (item 5). */
class TrainingRemainingItemsTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final UserAccountRepository users = mock(UserAccountRepository.class);
    private final TrainingNotifier notifier = mock(TrainingNotifier.class);
    private final TrainingReminderScheduler scheduler = new TrainingReminderScheduler(jdbc, users, notifier, null, null, null, null, null, null);

    @Test
    void anEmptyRemarkOfTheHeadPrintsNotApplicable() {
        assertThat(TrainingFormExportService.headRemarks(null)).isEqualTo("N/A");
        assertThat(TrainingFormExportService.headRemarks("   ")).isEqualTo("N/A");
        assertThat(TrainingFormExportService.headRemarks("  Read in full  ")).isEqualTo("Read in full");
    }

    @Test
    void theOrganizerAndTheTrainerAreRemindedOnceForTheWeek() {
        UUID activity = UUID.randomUUID(), session = UUID.randomUUID(), organizer = UUID.randomUUID(), trainer = UUID.randomUUID();
        UserAccount organizerAccount = active(), trainerAccount = active();
        when(users.findById(organizer)).thenReturn(Optional.of(organizerAccount));
        when(users.findById(trainer)).thenReturn(Optional.of(trainerAccount));
        when(jdbc.queryForList(contains("s.scheduled_on < ?"), any(Object[].class))).thenReturn(List.of(Map.of(
                "session_id", session, "session_no", 1, "scheduled_on", java.sql.Date.valueOf("2026-12-10"), "trainer_user_id", trainer,
                "activity_id", activity, "training_number", "TRN/QA/26-001", "training_topics", "SOP.0001", "created_by", organizer)));

        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "attendanceNotRecorded", LocalDate.of(2026, 12, 17));

        assertThat(sent).isEqualTo(2);
        ArgumentCaptor<String> key = ArgumentCaptor.forClass(String.class);
        verify(notifier, times(2)).sendKeyed(eq("TRAINING_ATTENDANCE_NOT_RECORDED"), any(), isNull(), eq("Training: record the attendance"), anyString(), eq("TRAINING_ACTIVITY"), eq(activity), key.capture(), any(), any(), any());
        assertThat(key.getAllValues()).containsExactly("attendance-missing:" + session + ":" + organizer + ":2026-W51", "attendance-missing:" + session + ":" + trainer + ":2026-W51");
    }

    @Test
    void whenTheOrganizerIsTheTrainerTheyAreRemindedOnce() {
        UUID activity = UUID.randomUUID(), session = UUID.randomUUID(), both = UUID.randomUUID();
        UserAccount account = active();
        when(users.findById(both)).thenReturn(Optional.of(account));
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of(Map.of(
                "session_id", session, "session_no", 1, "scheduled_on", java.sql.Date.valueOf("2026-12-10"), "trainer_user_id", both,
                "activity_id", activity, "training_number", "TRN/QA/26-001", "training_topics", "SOP.0001", "created_by", both)));

        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "attendanceNotRecorded", LocalDate.of(2026, 12, 17));

        assertThat(sent).isEqualTo(1);
    }

    @Test
    void theQueryLooksOnlyAtASessionThatStillWaitsForItsRollCall() {
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of());
        ReflectionTestUtils.invokeMethod(scheduler, "attendanceNotRecorded", LocalDate.of(2026, 12, 17));
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(sql.capture(), any(Object[].class));
        assertThat(sql.getValue()).contains("a.status in ('NOTIFIED', 'IN_PROGRESS')").contains("s.status = 'PLANNED'").contains("s.held_on is null").contains("s.scheduled_on < ?")
                .contains("<> 'SELF_READING'").contains("p.state = 'INVITED'");
        verifyNoInteractions(notifier);
    }

    @Test
    void aSuspendedRecipientIsLeftOut() {
        UUID activity = UUID.randomUUID(), session = UUID.randomUUID(), organizer = UUID.randomUUID();
        UserAccount away = mock(UserAccount.class);
        when(away.getStatus()).thenReturn(UserStatus.Suspended);
        when(users.findById(organizer)).thenReturn(Optional.of(away));
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of(Map.of(
                "session_id", session, "session_no", 1, "scheduled_on", java.sql.Date.valueOf("2026-12-10"),
                "activity_id", activity, "training_number", "TRN/QA/26-001", "training_topics", "SOP.0001", "created_by", organizer)));

        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "attendanceNotRecorded", LocalDate.of(2026, 12, 17));

        assertThat(sent).isZero();
        verifyNoInteractions(notifier);
    }

    private static UserAccount active() {
        UserAccount u = mock(UserAccount.class);
        when(u.getStatus()).thenReturn(UserStatus.Active);
        return u;
    }
}
