package com.eqms.service.training;

import com.eqms.entity.UserAccount;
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

/** Owner 2026-12-04, option 4A (SOP.0003 5.1): the head of the department of people absent and not yet in a make-up is told every week; nothing is blocked; never the organizer twice. */
class TrainingMakeupHeadReminderTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final UserAccountRepository users = mock(UserAccountRepository.class);
    private final TrainingNotifier notifier = mock(TrainingNotifier.class);
    private final TrainingReminderScheduler scheduler = new TrainingReminderScheduler(jdbc, users, notifier, null, null, null, null, null, null);

    @Test
    void theHeadOfTheDepartmentIsToldWithTheNamesOfTheirPeople() {
        UUID activity = UUID.randomUUID(), head = UUID.randomUUID();
        UserAccount headAccount = mock(UserAccount.class);
        when(users.findById(head)).thenReturn(Optional.of(headAccount));
        when(jdbc.queryForList(contains("d.department_head_id as head_id"), any(Object[].class))).thenReturn(List.of(Map.of(
                "id", activity, "training_number", "TRN/QC/26-001", "due_date", java.sql.Date.valueOf("2026-11-01"), "head_id", head,
                "department", "Quality Control", "names", "Person A, Person B", "people", 2L)));

        Integer sent = ReflectionTestUtils.invokeMethod(scheduler, "makeupRemindersToHeads", 14, LocalDate.of(2026, 12, 4), "2026-W49");

        assertThat(sent).isEqualTo(1);
        ArgumentCaptor<String> body = ArgumentCaptor.forClass(String.class);
        verify(notifier).sendKeyed(eq("TRAINING_MAKEUP_PENDING_HEAD"), eq(headAccount), isNull(), eq("Training: not yet trained"), body.capture(), eq("TRAINING_ACTIVITY"), eq(activity),
                eq("makeup-pending-head:2026-W49:" + head), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        assertThat(body.getValue()).contains("Person A, Person B").contains("TRN/QC/26-001").contains("SOP.0003 5.1").contains("Quality Control");
    }

    @Test
    void theQueryLeavesOutAHeadWhoOrganizedTheTrainingAndPeopleAlreadyInAMakeUp() {
        when(jdbc.queryForList(anyString(), any(Object[].class))).thenReturn(List.of());
        ReflectionTestUtils.invokeMethod(scheduler, "makeupRemindersToHeads", 14, LocalDate.of(2026, 12, 4), "2026-W49");
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(sql.capture(), any(Object[].class));
        assertThat(sql.getValue()).contains("d.department_head_id is distinct from a.created_by").contains("p.state = 'ABSENT'").contains("u.status = 'Active'")
                .contains("not exists (select 1 from training_activities c where c.parent_activity_id = a.id");
        verifyNoInteractions(notifier);
    }
}
