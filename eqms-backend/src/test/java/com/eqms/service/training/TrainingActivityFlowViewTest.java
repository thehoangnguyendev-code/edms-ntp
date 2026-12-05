package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * Owner 2026-12-04, option 1A: a person named in the flow of an activity (trainer, approver, list preparer; SOP.0003 5.3.4, 5.3.5) reads it without the permission to view activities.
 * Everybody else still needs the permission and its level (own department / all departments), and choosing approvers stays with the permission.
 */
class TrainingActivityFlowViewTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final TrainingAccess access = mock(TrainingAccess.class);
    private final TrainingStore store = mock(TrainingStore.class);
    private final UserAccount actor = mock(UserAccount.class);
    private final UUID id = UUID.randomUUID(), department = UUID.randomUUID();
    private TrainingActivityService service;

    @BeforeEach
    void setUp() {
        service = new TrainingActivityService(jdbc, access, store, null, null, null, null, null, null, null, null, null, null, null);
        when(store.activity(id)).thenReturn(Optional.of(Map.of("id", id, "organizer_department_id", department)));
        doThrow(new SecurityException(TrainingAccess.DENIED)).when(access).require(eq(actor), any(String[].class));
        doThrow(new SecurityException(TrainingAccess.DENIED)).when(access).require(actor, "training.activity.view");
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any(Object[].class))).thenReturn(0);
    }

    private Map<?, ?> visible() {
        return ReflectionTestUtils.invokeMethod(service, "visible", actor, id);
    }

    @Test
    void aPersonNamedInTheFlowReadsTheActivityWithoutThePermission() {
        when(access.namedInActivityFlow(actor, id)).thenReturn(true);
        assertThat(visible().get("id")).isEqualTo(id);
    }

    @Test
    void anybodyElseWithoutThePermissionIsRefused() {
        when(access.namedInActivityFlow(actor, id)).thenReturn(false);
        assertThatThrownBy(this::visible).isInstanceOf(SecurityException.class);
    }

    @Test
    void thePermissionWithTheLevelAllDepartmentsStillReadsEveryActivity() {
        when(access.namedInActivityFlow(actor, id)).thenReturn(false);
        doNothing().when(access).require(actor, "training.activity.view");
        doNothing().when(access).requireScope(actor, department);
        assertThat(visible().get("id")).isEqualTo(id);
    }

    @Test
    void choosingTheApproversIsNotOpenedToThePeopleOfTheFlow() {
        when(access.namedInActivityFlow(actor, id)).thenReturn(true);
        assertThatThrownBy(() -> service.eligibleApprovers(actor, id, "CONTENT_APPROVE", null, 1, 10)).isInstanceOf(RuntimeException.class);
        verify(access).require(actor, "training.activity.view");
    }
}
