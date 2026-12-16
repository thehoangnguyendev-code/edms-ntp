package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** SOP.0003 5.1.3 (2026-11-29): QA is told, once, by e-mail when the training of a new or upgraded document is confirmed after the 10-day term; nothing is blocked. */
class TrainingLateCompletionNoticeTest {

    private final UUID department = UUID.randomUUID();

    private UserAccount person(String name) {
        UserAccount u = mock(UserAccount.class);
        when(u.getId()).thenReturn(UUID.randomUUID());
        when(u.getStatus()).thenReturn(UserStatus.Active);
        when(u.getUsername()).thenReturn(name);
        return u;
    }

    private Map<String, Object> activity(String kindReason, LocalDate due) {
        Map<String, Object> a = new HashMap<>();
        a.put("id", UUID.randomUUID());
        a.put("training_number", "TRN/QC/26-001");
        a.put("training_topics", "SOP.0001");
        a.put("document_id", UUID.randomUUID());
        a.put("kind_reason", kindReason);
        a.put("due_date", due == null ? null : java.sql.Date.valueOf(due));
        a.put("organizer_department_id", department);
        return a;
    }

    private void run(Map<String, Object> activity, LocalDate completedOn, TrainingNotifier notifier, UserAccount actor, UserAccount qa) {
        TrainingActivityService service = mock(TrainingActivityService.class, Mockito.CALLS_REAL_METHODS);
        UserAccountRepository users = mock(UserAccountRepository.class);
        TrainingAccess access = mock(TrainingAccess.class);
        when(users.findAll()).thenReturn(List.of(actor, qa));
        TrainingApprovalService approvals = mock(TrainingApprovalService.class);
        when(approvals.eligibleUsers(eq("ACTIVITY_COMPLETE"), eq(department), any())).thenReturn(List.of(actor));
        when(access.codes(any())).thenReturn(Set.of("training.attendance.receive"));
        when(access.inScope(any(), eq(department))).thenReturn(true);
        ReflectionTestUtils.setField(service, "users", users);
        ReflectionTestUtils.setField(service, "access", access);
        ReflectionTestUtils.setField(service, "approvals", approvals);
        ReflectionTestUtils.setField(service, "notifier", notifier);
        ReflectionTestUtils.invokeMethod(service, "tellQaWhenLate", actor, activity, (UUID) activity.get("id"), completedOn);
    }

    @Test
    void qaIsToldWhenTheTrainingIsConfirmedAfterTheTermAndTheActorIsNot() {
        TrainingNotifier notifier = mock(TrainingNotifier.class);
        UserAccount actor = person("dco"), qa = person("qa");
        Map<String, Object> a = activity("NEW_SOP", LocalDate.of(2026, 11, 26));
        run(a, LocalDate.of(2026, 11, 29), notifier, actor, qa);
        verify(notifier).sendKeyed(eq("TRAINING_COMPLETED_LATE"), eq(qa), eq(actor), any(), any(), eq("TRAINING_ACTIVITY"), eq((UUID) a.get("id")), any(), any(), any(), any());
        verify(notifier, never()).sendKeyed(eq("TRAINING_COMPLETED_LATE"), eq(actor), any(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void nobodyIsToldOnTimeOrForAnotherKindOfTraining() {
        TrainingNotifier notifier = mock(TrainingNotifier.class);
        UserAccount actor = person("dco"), qa = person("qa");
        run(activity("NEW_SOP", LocalDate.of(2026, 11, 29)), LocalDate.of(2026, 11, 29), notifier, actor, qa);
        run(activity("ANNUAL", LocalDate.of(2026, 11, 1)), LocalDate.of(2026, 11, 29), notifier, actor, qa);
        run(activity("SOP_VERSION", null), LocalDate.of(2026, 11, 29), notifier, actor, qa);
        verify(notifier, never()).sendKeyed(any(), any(), any(), any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }
}
