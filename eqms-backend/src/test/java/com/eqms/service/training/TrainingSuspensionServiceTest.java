package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** D-12: a failed assessment raises "work suspended"; the retraining that is passed ends it; nobody resumes it by hand (owner decision 2026-11-23). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingSuspensionServiceTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingAccess access;
    @Mock TrainingStore store;
    @Mock UserAccountRepository users;
    @Mock TrainingNotifier notifier;
    @Mock TrainingRecipients recipients;

    private final UUID activityId = UUID.randomUUID();
    private final UUID personId = UUID.randomUUID();
    private final UUID participantId = UUID.randomUUID();
    private final UUID departmentId = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);
    private final UserAccount trainee = mock(UserAccount.class);
    private TrainingSuspensionService service;

    @BeforeEach
    void setUp() {
        when(actor.getId()).thenReturn(UUID.randomUUID());
        when(actor.getFullName()).thenReturn("Head Of Unit");
        when(trainee.getId()).thenReturn(personId);
        when(users.findById(personId)).thenReturn(Optional.of(trainee));
        when(access.departmentOf(trainee)).thenReturn(departmentId);
        when(access.departmentOf(any(UserAccount.class))).thenReturn(departmentId);
        service = new TrainingSuspensionService(jdbc, access, store, users, notifier, recipients);
    }

    private Map<String, Object> activity() {
        Map<String, Object> a = new HashMap<>();
        a.put("id", activityId);
        a.put("training_number", "TRN/QA/26-001");
        a.put("training_topics", "GMP basics");
        return a;
    }

    private Map<String, Object> participant(UUID person) {
        Map<String, Object> p = new HashMap<>();
        p.put("id", participantId);
        p.put("person_user_id", person);
        p.put("session_id", UUID.randomUUID());
        p.put("full_name", "Anne");
        return p;
    }

    @Test
    void aFailedAssessmentRaisesTheFlagWritesTheAuditTrailAndTellsThePerson() {
        when(jdbc.update(contains("insert into training_work_suspensions"), any(), any(), any(), any(), any(), any(), any())).thenReturn(1);

        service.raise(actor, activity(), participant(personId), new BigDecimal("55.00"));

        verify(store).auditActivity(eq(actor), any(), eq("TRAINING_WORK_SUSPENSION_RAISED"), any(), eq("OPEN"), contains("did not pass (55.00%)"), any());
        verify(notifier).sendKeyed(eq("TRAINING_WORK_SUSPENDED"), eq(trainee), eq(actor), any(), any(), any(), eq(activityId), any(), any(), any(), org.mockito.ArgumentMatchers.argThat(m -> m.get("localTitle").equals("Đào tạo: cần đào tạo lại")));
    }

    @Test
    void aSecondFailureOfTheSameParticipantChangesNothingBecauseTheFlagIsAlreadyUp() {
        when(jdbc.update(contains("insert into training_work_suspensions"), any(), any(), any(), any(), any(), any(), any())).thenReturn(0);

        service.raise(actor, activity(), participant(personId), new BigDecimal("40"));

        verify(store, never()).auditActivity(any(), any(), any(), any(), any(), any(), any());
        verify(notifier, never()).sendKeyed(any(), any(), any(), any(), any(), any(), any(), any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void passingTheRetrainingLimitIsWrittenInTheAuditTrailAlsoWhenThereIsNoHeadToTell() {
        when(jdbc.queryForObject(contains("from training_assessments"), eq(Integer.class), any(Object[].class))).thenReturn(3);
        when(jdbc.queryForObject(contains("select retraining_limit"), eq(Integer.class))).thenReturn(2);

        service.raise(actor, activity(), participant(personId), new BigDecimal("40"));

        verify(store).auditActivity(eq(actor), any(), eq("TRAINING_RETRAINING_LIMIT_PASSED"), any(), any(), contains("Anne did not pass the assessment 3 times"), any());
    }

    @Test
    void anOutsiderHasNoAccountAndRaisesNoFlag() {
        service.raise(actor, activity(), participant(null), new BigDecimal("40"));

        verify(jdbc, never()).update(contains("insert into training_work_suspensions"), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void passingTheRetrainingOfTheActivityEndsTheSuspensionAndIsAudited() {
        UUID parent = UUID.randomUUID();
        UUID suspension = UUID.randomUUID();
        Map<String, Object> retraining = activity();
        retraining.put("parent_activity_id", parent);
        when(jdbc.queryForList(contains("from training_work_suspensions where status = 'OPEN'"), any(Object[].class))).thenReturn(List.of(Map.of("id", suspension, "activity_id", parent)));
        when(jdbc.update(contains("update training_work_suspensions set status='CLEARED'"), any(), any(), eq(suspension))).thenReturn(1);
        when(store.activity(parent)).thenReturn(Optional.of(activity()));

        service.clearOnPass(actor, retraining, participant(personId));

        verify(store).auditActivity(eq(actor), any(), eq("TRAINING_WORK_SUSPENSION_CLEARED"), eq("OPEN"), eq("CLEARED"), contains("retraining was passed"), any());
    }

    @Test
    void passingASecondRetrainingEndsTheFlagRaisedByTheFirstRetrainingToo() {
        UUID root = UUID.randomUUID();
        UUID firstRetraining = UUID.randomUUID();
        UUID flagOfFirstRetraining = UUID.randomUUID();
        Map<String, Object> secondRetraining = activity();
        secondRetraining.put("parent_activity_id", root);
        Map<String, Object> person = participant(personId);
        when(jdbc.queryForList(contains("activity_id in (select id from training_activities where parent_activity_id = ?)"), any(Object[].class)))
                .thenReturn(List.of(Map.of("id", flagOfFirstRetraining, "activity_id", firstRetraining)));
        when(jdbc.update(contains("update training_work_suspensions set status='CLEARED'"), any(), any(), eq(flagOfFirstRetraining))).thenReturn(1);
        when(store.activity(firstRetraining)).thenReturn(Optional.of(activity()));

        service.clearOnPass(actor, secondRetraining, person);

        verify(jdbc).queryForList(contains("person_user_id = ? and (activity_id = ?"), eq(new Object[] {person.get("id"), personId, root, root}));
        verify(store).auditActivity(eq(actor), any(), eq("TRAINING_WORK_SUSPENSION_CLEARED"), eq("OPEN"), eq("CLEARED"), contains("retraining was passed"), any());
    }

    @Test
    void noOneCanResumeTheWorkByHandOnlyThePassedRetrainingEndsTheFlag() {
        // the owner decided on 2026-11-23 that the flag ends only when the retraining is passed (SOP.0003 5.3.7); the old resume path must not come back unnoticed
        assertThat(java.util.Arrays.stream(TrainingSuspensionService.class.getDeclaredMethods()).map(java.lang.reflect.Method::getName)).noneMatch(n -> n.toLowerCase().contains("resume"));
        assertThat(java.util.Arrays.stream(TrainingSuspensionService.class.getDeclaredClasses()).map(Class::getSimpleName)).doesNotContain("ResumeRequest");
    }
}
