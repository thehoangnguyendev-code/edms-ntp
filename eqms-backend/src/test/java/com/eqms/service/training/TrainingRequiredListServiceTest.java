package com.eqms.service.training;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** SOP.0003 5.3.4: the department sends Document Control the list of the people to be trained, signed; a change needs a reason; what was sent is never changed. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingRequiredListServiceTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingAccess access;
    @Mock TrainingStore store;
    @Mock ElectronicSignatureService signatures;
    @Mock TrainingImpactService impacts;
    @Mock TrainingNotifier notifier;
    @Mock TrainingRecipients recipients;
    @Mock AuditTrailService audit;
    @Mock TrainingDocumentIntegrationService integration;

    private final UUID lineId = UUID.randomUUID();
    private final UUID departmentId = UUID.randomUUID();
    private final UUID documentId = UUID.randomUUID();
    private final UUID activityId = UUID.randomUUID();
    private final UUID anne = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);
    private final UserAccount dco = mock(UserAccount.class);
    private TrainingRequiredListService service;

    private Map<String, Object> line(boolean assessable, boolean needs, boolean listPending, long count) {
        Map<String, Object> line = new HashMap<>();
        line.put("id", lineId);
        line.put("assessing_department_id", departmentId);
        line.put("department_name", "Production");
        line.put("document_id", documentId);
        line.put("document_number", "SOP.10500");
        line.put("document_name", "Cleaning");
        line.put("assessable", assessable);
        line.put("needs_training", needs);
        line.put("new_style", true);
        line.put("list_pending", listPending);
        line.put("required_count", count);
        line.put("activity_id", activityId);
        return line;
    }

    @BeforeEach
    void setUp() {
        when(actor.getId()).thenReturn(UUID.randomUUID());
        when(actor.getFullName()).thenReturn("Production Head");
        when(dco.getId()).thenReturn(UUID.randomUUID());
        when(store.auditService()).thenReturn(audit);
        when(impacts.line(lineId)).thenReturn(line(true, true, true, 3));
        when(access.has(actor, "training.matrix.manage")).thenReturn(true);
        when(access.inOwnDepartment(actor, departmentId)).thenReturn(true);
        when(access.has(actor, "training.matrix.view", "training.matrix.manage", "training.activity.close")).thenReturn(true);
        when(access.inScope(actor, departmentId)).thenReturn(true);
        ElectronicSignature signature = mock(ElectronicSignature.class);
        when(signature.getId()).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any())).thenReturn(signature);
        when(recipients.closers(departmentId)).thenReturn(List.of(dco, actor));
        when(store.activity(activityId)).thenReturn(Optional.of(Map.of("id", activityId)));
        service = new TrainingRequiredListService(jdbc, access, store, signatures, impacts, notifier, recipients);
        ReflectionTestUtils.setField(service, "integration", integration);
    }

    @Test
    void aPersonOfAnotherDepartmentCannotChangeTheList() {
        when(access.inOwnDepartment(actor, departmentId)).thenReturn(false);

        assertThatThrownBy(() -> service.add(actor, lineId, List.of(anne), "New in the area")).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.submit(actor, lineId, "token")).isInstanceOf(SecurityException.class);
        verify(jdbc, never()).update(contains("insert into training_required_people"), any(Object[].class));
    }

    @Test
    void aDepartmentThatNeedsNoTrainingHasNoListToChangeOrSend() {
        when(impacts.line(lineId)).thenReturn(line(true, false, false, 0));

        assertThatThrownBy(() -> service.add(actor, lineId, List.of(anne), "r")).isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_LIST_NOT_NEEDED");
        assertThatThrownBy(() -> service.submit(actor, lineId, "token")).isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_LIST_NOT_NEEDED");
    }

    @Test
    void theListCannotBeChangedAfterTheParticipantsAreNotified() {
        when(impacts.line(lineId)).thenReturn(line(false, true, false, 3));

        assertThatThrownBy(() -> service.add(actor, lineId, List.of(anne), "r")).isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_IMPACT_AFTER_NOTICE");
    }

    @Test
    void aPersonAddedByHandNeedsAReasonAndMustBeAnActiveOrAwayUser() {
        assertThatThrownBy(() -> service.add(actor, lineId, List.of(anne), " ")).hasMessage("TRAINING_REASON_REQUIRED");
        when(jdbc.queryForList(contains("select u.full_name from app_users u where u.id = ? and u.status in ('Active', 'Suspended') and (coalesce(u.department_id,"), eq(String.class), eq(anne), any(), any())).thenReturn(List.of());
        assertThatThrownBy(() -> service.add(actor, lineId, List.of(anne), "New in the area")).hasMessage("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
    }

    @Test
    void aPersonAddedByHandIsKeptWithTheReasonAndAuditedOnTheDocument() {
        when(jdbc.queryForList(contains("select u.full_name from app_users u where u.id = ? and u.status in ('Active', 'Suspended') and (coalesce(u.department_id,"), eq(String.class), eq(anne), any(), any())).thenReturn(List.of("Anne Tran"));
        when(jdbc.update(contains("insert into training_required_people"), any(Object[].class))).thenReturn(1);

        service.add(actor, lineId, List.of(anne), "New in the area");

        verify(jdbc).update(contains("insert into training_required_people"), eq(lineId), eq(anne), eq("New in the area"), any());
        verify(audit).logAs(eq(actor), eq("DOCUMENT"), eq("SOP.10500"), eq(documentId), eq("TRAINING_REQUIRED_PEOPLE_CHANGED"), any(), any(), contains("Production"), any());
    }

    @Test
    void aPersonTakenOffNeedsAConfirmationNotAReason() {
        when(jdbc.queryForList(contains("select u.full_name from training_required_people p"), eq(String.class), eq(lineId), eq(anne))).thenReturn(List.of("Anne Tran"));

        service.remove(actor, lineId, anne, null);

        verify(jdbc).update(contains("delete from training_required_people where distribution_id = ? and person_user_id = ?"), eq(lineId), eq(anne));
        verify(audit).logAs(eq(actor), eq("DOCUMENT"), eq("SOP.10500"), eq(documentId), eq("TRAINING_REQUIRED_PEOPLE_CHANGED"), any(), any(), contains("Person taken off the list"), any());
    }

    @Test
    void aReasonGivenWhenTakingAPersonOffIsStillKeptInTheAuditTrail() {
        when(jdbc.queryForList(contains("select u.full_name from training_required_people p"), eq(String.class), eq(lineId), eq(anne))).thenReturn(List.of("Anne Tran"));

        service.remove(actor, lineId, anne, "Left the department");

        verify(audit).logAs(eq(actor), eq("DOCUMENT"), eq("SOP.10500"), eq(documentId), eq("TRAINING_REQUIRED_PEOPLE_CHANGED"), any(), any(), contains("Left the department"), any());
    }

    @Test
    void anEmptyListCannotBeSentAndASignatureIsNeeded() {
        when(impacts.line(lineId)).thenReturn(line(true, true, true, 0));
        assertThatThrownBy(() -> service.submit(actor, lineId, "token")).isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_LIST_EMPTY");

        when(impacts.line(lineId)).thenReturn(line(true, true, true, 3));
        assertThatThrownBy(() -> service.submit(actor, lineId, " ")).hasMessage("TRAINING_SIGNATURE_REQUIRED");
        verify(jdbc, never()).update(contains("insert into training_list_submissions"), any(Object[].class));
    }

    @Test
    void aListThatWasAlreadySentIsNotSentTwice() {
        when(impacts.line(lineId)).thenReturn(line(true, true, false, 3));

        assertThatThrownBy(() -> service.submit(actor, lineId, "token")).isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_LIST_ALREADY_SENT");
    }

    @Test
    void theSignedListIsKeptAsASnapshotAndDocumentControlIsToldButNotThePersonWhoSentIt() {
        service.submit(actor, lineId, "token");

        verify(signatures).createEntitySignature(eq("TRAINING_REQUIRED_LIST"), any(), contains("SOP.10500"), eq(actor), eq("token"), eq("TRAINING_LIST_SUBMITTED"), any(), any(), any(), any());
        verify(jdbc).update(contains("insert into training_list_submissions"), any(), eq(lineId), any(), any(), eq(lineId));
        verify(notifier).sendKeyed(eq("TRAINING_REQUIRED_LIST_SUBMITTED"), eq(dco), eq(actor), anyString(), contains("3 people"), eq("TRAINING_DOCUMENT_IMPACT_LINE"), eq(lineId), anyString(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        verify(notifier, never()).sendKeyed(eq("TRAINING_REQUIRED_LIST_SUBMITTED"), eq(actor), any(), anyString(), anyString(), anyString(), any(), anyString(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        // a department added after the training opened gets a session of its own
        verify(integration).addLateDepartmentSession(activityId, lineId, actor);
        assertThat(line(true, true, true, 3).get("department_name")).isEqualTo("Production");
    }
}
