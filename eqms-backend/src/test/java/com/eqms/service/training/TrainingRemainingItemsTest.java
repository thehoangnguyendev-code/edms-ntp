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

    /** Item 25: the signature that refused an earlier round is not printed on APD.0011; the signatures of the version as it stands are. */
    @Test
    void theRefusalOfAnEarlierRoundIsNotPrintedOnTheMatrixForm() {
        UUID prepared = UUID.randomUUID(), refused = UUID.randomUUID(), approved = UUID.randomUUID();
        Map<String, Object> version = Map.of("prepareSignatureId", prepared, "approvers", List.of(
                Map.of("status", "DONE", "signatureId", refused), Map.of("status", "DONE", "signatureId", approved)));

        assertThat(TrainingMatrixFormService.signaturesToPrint(version, java.util.Set.of(refused))).containsExactly(prepared, approved);
        assertThat(TrainingMatrixFormService.signaturesToPrint(version)).containsExactly(prepared, refused, approved);
    }

    /** The superior, subordinates and substitute print as N/A when nobody is named; a paper copy keeps the box empty for a hand-written name. */
    @Test
    void aPersonNotNamedOnTheJobAssignmentFormPrintsAsNa() throws Exception {
        java.lang.reflect.Method m = TrainingFormExportService.class.getDeclaredMethod("namedOrNa", Object.class, boolean.class);
        m.setAccessible(true);
        assertThat(m.invoke(null, null, false)).isEqualTo("N/A");
        assertThat(m.invoke(null, "  ", false)).isEqualTo("N/A");
        assertThat(m.invoke(null, "Doan Thu Ha (Head of QC)", false)).isEqualTo("Doan Thu Ha (Head of QC)");
        assertThat(m.invoke(null, null, true)).isEqualTo("");
    }

    /** Where the form has a box for the department, the position line carries the name of the position only. */
    @Test
    void thePositionLineOfTheFirstAssignmentCarriesNoDepartment() throws Exception {
        java.lang.reflect.Method m = TrainingFormExportService.class.getDeclaredMethod("roleLines", Object.class, String.class, boolean.class);
        m.setAccessible(true);
        List<Map<String, Object>> roles = List.of(Map.of("name", "QA Specialist", "department", "Quality Assurance"));
        assertThat(m.invoke(null, roles, "x", false)).isEqualTo("QA Specialist");
        assertThat(m.invoke(null, roles, "x", true)).isEqualTo("QA Specialist (Quality Assurance)");
    }

    private TrainingFormExportService exportWith(TrainingJobAssignmentService jobs, TrainingFileService files, JdbcTemplate db) {
        TrainingFormExportService service = new TrainingFormExportService(db, null, null, null, null, jobs, null, null);
        ReflectionTestUtils.setField(service, "fileService", files);
        return service;
    }

    /** The final PDF of the job assignment exists only once every signature is in (Effective or replaced). */
    @Test
    void theFinalFormOfAJobAssignmentIsRefusedWhileItIsNotEffective() {
        TrainingJobAssignmentService jobs = mock(TrainingJobAssignmentService.class);
        UserAccount actor = active();
        UUID id = UUID.randomUUID();
        when(jobs.get(actor, id)).thenReturn(Map.of("status", "PENDING_RECEIVER"));

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> exportWith(jobs, mock(TrainingFileService.class), jdbc).finalJobAssignment(actor, id))
                .hasMessageContaining("TRAINING_FINAL_FORM_NOT_READY");
    }

    /** Once made, the final PDF is read back from the store (its SHA-256 is checked there) and never written again. */
    @Test
    void theFinalFormIsReadBackFromTheStoreAndNotMadeAgain() {
        TrainingJobAssignmentService jobs = mock(TrainingJobAssignmentService.class);
        TrainingFileService files = mock(TrainingFileService.class);
        UserAccount actor = active();
        UUID id = UUID.randomUUID();
        when(jobs.get(actor, id)).thenReturn(Map.of("status", "EFFECTIVE"));
        when(jdbc.queryForList(startsWith("select file_name, provider"), eq(id))).thenReturn(List.of(Map.of("file_name", "APD.0024_x.pdf", "provider", "MINIO", "stored_path", "p", "sha256", "abc")));
        when(files.readStored("MINIO", "p", "abc")).thenReturn(new byte[] {1, 2, 3});

        Map<String, Object> file = exportWith(jobs, files, jdbc).finalJobAssignment(actor, id);

        assertThat((byte[]) file.get("bytes")).containsExactly(1, 2, 3);
        assertThat(file.get("name")).isEqualTo("APD.0024_x.pdf");
        verify(files, never()).storeBytes(any(), anyString(), anyString(), any());
    }

    /** The tab shows the PDF with the watermark of the preview settings for the viewer; the stored file itself stays as it was made. */
    @Test
    void theFormShownInTheTabCarriesTheWatermarkOfTheViewer() {
        TrainingJobAssignmentService jobs = mock(TrainingJobAssignmentService.class);
        TrainingFileService files = mock(TrainingFileService.class);
        TrainingPreviewMarking marking = mock(TrainingPreviewMarking.class);
        UserAccount actor = active();
        UUID id = UUID.randomUUID();
        when(jobs.get(actor, id)).thenReturn(Map.of("status", "EFFECTIVE"));
        when(jdbc.queryForList(startsWith("select file_name, provider"), eq(id))).thenReturn(List.of(Map.of("file_name", "APD.0024_x.pdf", "provider", "MINIO", "stored_path", "p", "sha256", "abc")));
        when(files.readStored("MINIO", "p", "abc")).thenReturn(new byte[] {1, 2, 3});
        when(marking.mark(any(byte[].class), eq(actor))).thenReturn(new byte[] {9, 9});
        TrainingFormExportService service = exportWith(jobs, files, jdbc);
        ReflectionTestUtils.setField(service, "marking", marking);

        Map<String, Object> shown = service.viewJobAssignment(actor, id);

        assertThat((byte[]) shown.get("bytes")).containsExactly(9, 9);
        assertThat((byte[]) service.finalJobAssignment(actor, id).get("bytes")).containsExactly(1, 2, 3);
    }

    private static UserAccount active() {
        UserAccount u = mock(UserAccount.class);
        when(u.getStatus()).thenReturn(UserStatus.Active);
        return u;
    }
}
