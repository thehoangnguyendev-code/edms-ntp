package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** DEC-TRAINING-2026-12-02-01: a return after a long absence (SOP.0003 5.1.1) is told to Quality Assurance at once, like a new employee; a move to another department is not. */
class TrainingAbsenceReturnNoticeTest {
    private final UUID eventId = UUID.randomUUID();
    private final UUID personId = UUID.randomUUID();
    private final UUID department = UUID.randomUUID();
    private final UUID qaDepartment = UUID.randomUUID();
    private JdbcTemplate jdbc;
    private TrainingRecipients recipients;
    private TrainingNotifier notifier;
    private TrainingPersonnelEventService service;
    private UserAccount head;
    private UserAccount qa;

    private static UserAccount person(String name) {
        UserAccount u = mock(UserAccount.class);
        when(u.getId()).thenReturn(UUID.randomUUID());
        when(u.getStatus()).thenReturn(UserStatus.Active);
        when(u.getUsername()).thenReturn(name);
        return u;
    }

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        recipients = mock(TrainingRecipients.class);
        notifier = mock(TrainingNotifier.class);
        service = mock(TrainingPersonnelEventService.class, Mockito.CALLS_REAL_METHODS);
        head = person("head");
        qa = person("qa");
        ReflectionTestUtils.setField(service, "jdbc", jdbc);
        ReflectionTestUtils.setField(service, "recipients", recipients);
        ReflectionTestUtils.setField(service, "notifier", notifier);
        when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("select id from departments where lower"), eq(UUID.class), any(Object[].class))).thenReturn(List.of(department));
        when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("where code = 'QA'"), eq(UUID.class))).thenReturn(List.of(qaDepartment));
        when(recipients.holders("training.job_assignment.manage", department)).thenReturn(List.of(head));
        when(recipients.holders("training.code.allocate", qaDepartment)).thenReturn(List.of(qa));
    }

    private void tell(String kind, boolean reminder) {
        Map<String, Object> event = new HashMap<>();
        event.put("id", eventId);
        event.put("person_user_id", personId);
        event.put("kind", kind);
        event.put("event_date", java.sql.Date.valueOf("2026-12-01"));
        event.put("full_name", "Nguyen Van A");
        event.put("employee_code", "NTP.0001");
        event.put("department", "Quality Control");
        when(jdbc.queryForList(org.mockito.ArgumentMatchers.contains("from training_personnel_events e join app_users"), eq(eventId))).thenReturn(List.of(event));
        ReflectionTestUtils.invokeMethod(service, "tellAbout", eventId, reminder);
    }

    @Test
    void aReturnAfterALongAbsenceIsToldToTheHeadAndToQualityAssuranceAtOnce() {
        tell("ABSENCE_RETURN", false);

        verify(notifier).sendKeyed(eq("TRAINING_PERSONNEL_EVENT"), eq(head), any(), anyString(), anyString(), anyString(), eq(eventId), anyString(), any(), any(), any());
        verify(notifier).sendKeyed(eq("TRAINING_PERSONNEL_EVENT"), eq(qa), any(), anyString(), anyString(), anyString(), eq(eventId), anyString(), any(), any(), any());
    }

    @Test
    void aMoveToAnotherDepartmentIsNotToldToQualityAssuranceUntilItIsAReminder() {
        tell("DEPT_TRANSFER", false);

        verify(notifier).sendKeyed(eq("TRAINING_PERSONNEL_EVENT"), eq(head), any(), anyString(), anyString(), anyString(), eq(eventId), anyString(), any(), any(), any());
        verify(notifier, never()).sendKeyed(eq("TRAINING_PERSONNEL_EVENT"), eq(qa), any(), anyString(), anyString(), anyString(), eq(eventId), anyString(), any(), any(), any());
    }

    @Test
    void aNewEmployeeStillReachesQualityAssurance() {
        tell("NEW_HIRE", false);

        verify(notifier).sendKeyed(eq("TRAINING_PERSONNEL_EVENT"), eq(qa), any(), anyString(), anyString(), anyString(), eq(eventId), anyString(), any(), any(), any());
        verify(jdbc, Mockito.atLeastOnce()).update(anyString(), eq(eventId));
    }
}
