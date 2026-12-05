package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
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
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * SOP.0003 5.3.1: each department of the Distribution List of a document assesses the effect of the document on its matrix; the assessment is signed, has a reason, and is checked against the matrix by
 * the server. Whether the revision requires training follows from the assessments, and a department that needs it sends Document Control the list of its people.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingImpactServiceTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingAccess access;
    @Mock TrainingStore store;
    @Mock ElectronicSignatureService signatures;
    @Mock AuditTrailService audit;
    @Mock TrainingDocumentIntegrationService integration;

    private final UUID lineId = UUID.randomUUID();
    private final UUID documentId = UUID.randomUUID();
    private final UUID revisionId = UUID.randomUUID();
    private final UUID departmentId = UUID.randomUUID();
    private final UUID positionId = UUID.randomUUID();
    private final UUID activityId = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);
    private TrainingImpactService service;

    private Map<String, Object> line(UUID department, boolean assessable, String impact, boolean needs, boolean listPending) {
        Map<String, Object> line = new HashMap<>();
        line.put("id", UUID.randomUUID());
        line.put("document_id", documentId);
        line.put("revision_id", revisionId);
        line.put("document_number", "SOP.10292");
        line.put("document_name", "Cleaning");
        line.put("assessing_department_id", department);
        line.put("department_name", "Quality Assurance");
        line.put("owner_department", true);
        line.put("assessable", assessable);
        line.put("impact_status", impact);
        line.put("needs_training", needs);
        line.put("list_pending", listPending);
        line.put("activity_status", assessable ? "RESERVED" : "COMPLETED");
        return line;
    }

    @BeforeEach
    void setUp() {
        when(actor.getId()).thenReturn(UUID.randomUUID());
        when(actor.getFullName()).thenReturn("Matrix Manager");
        when(store.auditService()).thenReturn(audit);
        Map<String, Object> theLine = line(departmentId, true, "PENDING", false, false);
        theLine.put("id", lineId);
        theLine.put("activity_id", null);
        when(jdbc.queryForList(contains("select l.* from ("), eq(lineId))).thenReturn(List.of(theLine));
        ElectronicSignature signature = mock(ElectronicSignature.class);
        when(signature.getId()).thenReturn(UUID.randomUUID());
        when(signatures.createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any())).thenReturn(signature);
        when(jdbc.queryForList(contains("from training_job_roles where id = ? and is_active and department_id = ?"), any(Object[].class))).thenReturn(List.of(Map.of("id", positionId, "name", "QA Specialist")));
        // the person belongs to the department of the line (SOP.0003 5.3.1: the department assesses)
        when(access.inOwnDepartment(actor, departmentId)).thenReturn(true);
        service = new TrainingImpactService(jdbc, access, store, signatures);
        ReflectionTestUtils.setField(service, "integration", integration);
        when(integration.refreshTraining(documentId, revisionId, actor)).thenReturn(activityId);
        when(store.activity(activityId)).thenReturn(java.util.Optional.of(Map.of("id", activityId, "training_number", "TRN/QA/26-001")));
    }

    /** "All departments" is only for a person who holds the all-department scope: the server refuses anybody else, whatever the screen offered. */
    @Test
    void allDepartmentsIsRefusedWithoutTheAllDepartmentScope() {
        when(access.allDepartments(actor)).thenReturn(false);
        assertThatThrownBy(() -> service.list(actor, null, true, null, null, null, false, null, null, null, 1, 10))
                .isInstanceOf(SecurityException.class).hasMessage(TrainingAccess.DENIED);
    }

    /** With the scope the list reads every department (no department condition) and a line is the person's own step only in their own department. */
    @Test
    void allDepartmentsListsEveryDepartment() {
        when(access.allDepartments(actor)).thenReturn(true);
        when(access.has(actor, "training.matrix.manage")).thenReturn(true);
        when(access.departmentOf(actor)).thenReturn(departmentId);
        when(jdbc.queryForObject(contains("select count(*) from ("), eq(Long.class), any(Object[].class))).thenReturn(0L);
        service.list(actor, null, true, null, null, null, false, "ASSESS", null, null, 1, 10);
        org.mockito.ArgumentCaptor<String> sql = org.mockito.ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(jdbc).queryForObject(sql.capture(), eq(Long.class), any(Object[].class));
        assertThat(sql.getValue()).contains(" where true").doesNotContain("l.assessing_department_id = ?").contains("l.assessing_department_id = '" + departmentId + "'::uuid");
    }

    private TrainingImpactService.AssessRequest request(String outcome, String reason, List<UUID> positions, String token) {
        return new TrainingImpactService.AssessRequest(outcome, reason, positions, token);
    }

    // ------------------------------------------------------------------ who may assess

    @Test
    void aPersonOfAnotherDepartmentCanLookButCannotAssess() {
        // the permission to see every department puts the line in the scope of the person, but the person is not of the department
        when(access.inOwnDepartment(actor, departmentId)).thenReturn(false);
        when(access.inScope(actor, departmentId)).thenReturn(true);

        assertThatThrownBy(() -> service.assess(actor, lineId, request("NO_TRAINING_IMPACT", "Editorial change only", List.of(), "token"))).isInstanceOf(SecurityException.class);
        verify(signatures, never()).createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(jdbc, never()).update(contains("insert into training_impact_assessments"), any(Object[].class));
    }

    @Test
    void aLineThatCannotBeActedOnAnyMoreCannotBeAssessed() {
        Map<String, Object> late = line(departmentId, false, "PENDING", false, false);
        late.put("id", lineId);
        when(jdbc.queryForList(contains("select l.* from ("), eq(lineId))).thenReturn(List.of(late));

        assertThatThrownBy(() -> service.assess(actor, lineId, request("NO_TRAINING_IMPACT", "Editorial change only", List.of(), "token")))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_IMPACT_AFTER_NOTICE");
    }

    @Test
    void aLineThatDoesNotExistIsNotRevealed() {
        UUID other = UUID.randomUUID();
        when(jdbc.queryForList(contains("select l.* from ("), eq(other))).thenReturn(List.of());

        assertThatThrownBy(() -> service.assess(actor, other, request("NO_TRAINING_IMPACT", "r", List.of(), "t"))).isInstanceOf(SecurityException.class);
    }

    // ------------------------------------------------------------------ the assessment

    @Test
    void anAssessmentNeedsAKnownOutcomeAndASignature() {
        assertThatThrownBy(() -> service.assess(actor, lineId, request("SOMETHING", "r", List.of(), "t"))).hasMessage("TRAINING_IMPACT_OUTCOME_INVALID");
        assertThatThrownBy(() -> service.assess(actor, lineId, request("NO_TRAINING_IMPACT", "Editorial", List.of(), null))).hasMessage("TRAINING_SIGNATURE_REQUIRED");
        verify(jdbc, never()).update(contains("insert into training_impact_assessments"), any(Object[].class));
    }

    /** SOP.0003 5.3.1: training is not required only on a basis (e.g. the impact assessment of Change Control), so the basis is written. Nothing is asked for when training is needed. */
    @Test
    void theBasisIsAskedForOnlyWhenNoTrainingIsRequired() {
        assertThatThrownBy(() -> service.assess(actor, lineId, request("NO_TRAINING_IMPACT", " ", List.of(), "t"))).hasMessage("TRAINING_REASON_REQUIRED");
        service.assess(actor, lineId, request("TRAINING_NEEDED", null, List.of(positionId), "t"));
        verify(jdbc).update(contains("insert into training_impact_assessments"), any(), any(), eq("MATRIX_UPDATE_NEEDED"), eq(""), any(), any(), any(), eq(departmentId), eq(lineId));
    }

    @Test
    void whenTrainingIsNeededThePositionsMustBeNamed() {
        assertThatThrownBy(() -> service.assess(actor, lineId, request("TRAINING_NEEDED", null, List.of(), "t"))).hasMessage("TRAINING_IMPACT_POSITION_REQUIRED");
    }

    @Test
    void whenTrainingIsNeededTheServerTellsFromTheEffectiveMatrixWhetherItMustBeUpdated() {
        when(jdbc.queryForObject(contains("select count(distinct c.position_id)"), eq(Long.class), any(Object[].class))).thenReturn(1L);
        when(jdbc.queryForObject(contains("from training_effective_requirements r where r.department_id = ? and r.document_id = ?"), eq(Boolean.class), eq(departmentId), eq(documentId))).thenReturn(true);

        service.assess(actor, lineId, request("TRAINING_NEEDED", null, List.of(positionId), "t"));

        // every position named is already in the effective matrix for the document: nothing to update
        verify(jdbc).update(contains("insert into training_impact_assessments"), any(), any(), eq("MATRIX_ALREADY_COVERS"), any(), any(), any(), any(), eq(departmentId), eq(lineId));
    }

    @Test
    void whenTheMatrixMustBeUpdatedThePositionsToTrainMustBeNamed() {
        assertThatThrownBy(() -> service.assess(actor, lineId, request("MATRIX_UPDATE_NEEDED", "New SOP", List.of(), "t"))).hasMessage("TRAINING_IMPACT_POSITION_REQUIRED");
    }

    @Test
    void aPositionOfAnotherDepartmentIsRefused() {
        when(jdbc.queryForList(contains("from training_job_roles where id = ? and is_active and department_id = ?"), any(Object[].class))).thenReturn(List.of());

        assertThatThrownBy(() -> service.assess(actor, lineId, request("MATRIX_UPDATE_NEEDED", "New SOP", List.of(positionId), "t"))).hasMessage("TRAINING_IMPACT_POSITION_INVALID");
    }

    @Test
    void sayingThatTheMatrixAlreadyCoversTheDocumentIsRefusedWhenNoEffectiveMatrixHasIt() {
        when(jdbc.queryForObject(contains("from training_effective_requirements r where r.department_id = ? and r.document_id = ?"), eq(Boolean.class), eq(departmentId), eq(documentId))).thenReturn(false);

        assertThatThrownBy(() -> service.assess(actor, lineId, request("MATRIX_ALREADY_COVERS", "Already in", List.of(), "t")))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("TRAINING_IMPACT_NOT_IN_MATRIX");
    }

    /** DEC-TRAINING-2026-12-01-01: "Training is needed" is not signed here (the list sent to Document Control is, and so is the matrix update); no token is asked for and none is used. */
    @Test
    void anAssessmentThatSaysTrainingIsNeededIsWrittenWithoutASignatureAndTheDepartmentPeopleAreProposedFromThePositions() {
        service.assess(actor, lineId, request("MATRIX_UPDATE_NEEDED", "New SOP for the QA team", List.of(positionId), null));

        verify(signatures, never()).createEntitySignature(any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
        verify(jdbc).update(contains("insert into training_impact_assessments"), any(), any(), eq("MATRIX_UPDATE_NEEDED"), eq("New SOP for the QA team"), any(), any(), eq(null), eq(departmentId), eq(lineId));
        // the people who hold the positions named go on the working list; the head changes it and sends it
        verify(jdbc).update(contains("delete from training_required_people"), eq(lineId), eq(false));
        verify(jdbc).update(contains("insert into training_required_people("), any(Object[].class));
        // whether the revision requires training, and the training itself, follow from the assessments
        verify(integration).refreshTraining(documentId, revisionId, actor);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<AuditTrailChangeResponse>> changes = ArgumentCaptor.forClass(List.class);
        verify(audit).logAs(eq(actor), eq("DOCUMENT"), eq("SOP.10292"), eq(documentId), eq("TRAINING_IMPACT_ASSESSED"), any(), any(), contains("Quality Assurance"), changes.capture());
        assertThat(changes.getValue()).extracting(AuditTrailChangeResponse::field).containsExactly("Department", "Impact on the training matrix", "Positions to be trained", "Reason");
        assertThat(changes.getValue().get(2).newValue()).isEqualTo("QA Specialist");
    }

    /** The decision that leaves a controlled document untrained is the one that is signed (with its basis as the reason). */
    @Test
    void anAssessmentThatNeedsNoTrainingIsSignedAndClearsTheListOfTheDepartmentAndProposesNobody() {
        service.assess(actor, lineId, request("NO_TRAINING_IMPACT", "Editorial change only", List.of(), "token"));

        verify(signatures).createEntitySignature(any(), any(), any(), any(), eq("token"), eq("TRAINING_IMPACT_ASSESSED"), any(), any(), any(), any());
        verify(jdbc).update(contains("insert into training_impact_assessments"), any(), any(), eq("NO_TRAINING_IMPACT"), eq("Editorial change only"), any(), any(), any(UUID.class), eq(departmentId), eq(lineId));
        verify(jdbc).update(contains("delete from training_required_people"), eq(lineId), eq(true));
        verify(jdbc, never()).update(contains("insert into training_required_people("), any(Object[].class));
        verify(integration).refreshTraining(documentId, revisionId, actor);
    }

    // ------------------------------------------------------------------ the queue

    private void listFixtures(Map<String, Object>... rows) {
        when(access.has(actor, "training.matrix.manage")).thenReturn(true);
        when(access.departmentOf(actor)).thenReturn(departmentId);
        when(jdbc.queryForObject(contains("select count(*)"), eq(Long.class), any(Object[].class))).thenReturn((long) rows.length);
        when(jdbc.queryForList(contains("select l.* from ("), any(Object[].class))).thenReturn(List.of(rows));
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> data(Map<String, Object> page) {
        return (List<Map<String, Object>>) page.get("data");
    }

    @SafeVarargs
    private final List<Map<String, Object>> listOf(Map<String, Object>... rows) {
        listFixtures(rows);
        return data(service.list(actor, departmentId, null, null, null, null, 1, 10));
    }

    @Test
    void theListOffersTheAssessmentOnlyForTheLinesOfTheDepartmentOfThePersonThatCanStillBeActedOn() {
        UUID other = UUID.randomUUID();
        List<Map<String, Object>> data = listOf(line(departmentId, true, "PENDING", false, false), line(other, true, "PENDING", false, false), line(departmentId, false, "PENDING", false, false));

        assertThat(data).extracting(r -> r.get("canAssess")).containsExactly(true, false, false);
    }

    @Test
    void everyLineSaysWhatIsLeftToDoAsAMachineValue() {
        UUID other = UUID.randomUUID();
        List<Map<String, Object>> data = listOf(
                line(departmentId, true, "PENDING", false, false),
                line(departmentId, true, "MATRIX_UPDATE_PENDING", true, false),
                line(departmentId, true, "DONE", true, true),
                line(departmentId, false, "PENDING", false, false),
                line(departmentId, false, "DONE", false, false),
                line(other, true, "PENDING", false, false),
                line(other, true, "DONE", true, true));

        assertThat(data).extracting(r -> r.get("nextAction")).containsExactly("ASSESS", "UPDATE_MATRIX", "SEND_LIST", "DEVIATION", "NONE", "AWAITING_ASSESSMENT", "AWAITING_LIST");
        assertThat(data).extracting(r -> r.get("canSendList")).containsExactly(false, true, true, false, false, false, false);
        assertThat(data).extracting(r -> r.get("deviation")).containsExactly(false, false, false, true, false, false, false);
    }

    @Test
    void theFilterActionNeededKnowsTwoValuesAndTheServerBuildsTheCondition() {
        listFixtures();

        service.list(actor, departmentId, null, null, null, false, "ASSESSABLE", null, null, 1, 10);
        service.list(actor, departmentId, null, null, null, false, "DEVIATION", null, null, 1, 10);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).queryForObject(sql.capture(), eq(Long.class), any(Object[].class));
        assertThat(sql.getAllValues().get(0)).contains("l.assessable and (l.impact_status <> 'DONE' or l.list_pending)");
        assertThat(sql.getAllValues().get(1)).contains("not l.assessable and l.impact_status <> 'DONE'");
        assertThatThrownBy(() -> service.list(actor, departmentId, null, null, null, false, "SOMETHING", null, null, 1, 10)).hasMessage("TRAINING_STATUS_INVALID");
    }

    /** The filter offers the same values as the column "Action Needed", so each value of the column has its own condition; the person's own step differs from somebody else's by whose department it is. */
    @Test
    void theFilterActionNeededOffersTheValuesOfTheColumnNotOnlyTwoGroups() {
        assertThat(TrainingImpactService.NEEDS).containsExactlyInAnyOrder("ASSESSABLE", "DEVIATION", "ASSESS", "UPDATE_MATRIX", "SEND_LIST", "AWAITING_ASSESSMENT", "AWAITING_LIST");

        assertThat(TrainingImpactService.needsCondition("ASSESS", true)).contains("l.impact_status = 'PENDING'").doesNotContain("and false");
        assertThat(TrainingImpactService.needsCondition("ASSESS", false)).endsWith("and false");
        assertThat(TrainingImpactService.needsCondition("AWAITING_ASSESSMENT", false)).doesNotContain("and false");
        assertThat(TrainingImpactService.needsCondition("AWAITING_ASSESSMENT", true)).endsWith("and false");
        assertThat(TrainingImpactService.needsCondition("SEND_LIST", true)).contains("l.list_pending").contains("l.impact_status <> 'PENDING'").doesNotContain("and false");
        assertThat(TrainingImpactService.needsCondition("AWAITING_LIST", true)).endsWith("and false");
        assertThat(TrainingImpactService.needsCondition("UPDATE_MATRIX", true)).contains("l.impact_status = 'MATRIX_UPDATE_PENDING'").contains("not l.list_pending");
        assertThatThrownBy(() -> TrainingImpactService.needsCondition("SOMETHING", true)).hasMessage("TRAINING_STATUS_INVALID");
    }

    @Test
    void whatTheDepartmentCanStillActOnComesFirstThenWhatBecameADeviationThenWhatIsDone() {
        listFixtures();

        service.list(actor, departmentId, null, null, null, null, 1, 10);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(sql.capture(), any(Object[].class));
        assertThat(sql.getValue()).contains("order by case when l.assessable and (l.impact_status <> 'DONE' or l.list_pending) then 0 when l.impact_status <> 'DONE' then 1 else 2 end");
    }

    @Test
    void theNumberInTheMenuCountsTheLinesOfTheOwnDepartmentAndNothingForAPersonWhoMayNotAssess() {
        listFixtures();
        service.list(actor, departmentId, null, null, null, true, null, null, 1, 1);
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForObject(sql.capture(), eq(Long.class), any(Object[].class));
        assertThat(sql.getValue()).contains("l.assessable and (l.impact_status <> 'DONE' or l.list_pending)");

        when(access.has(actor, "training.matrix.manage")).thenReturn(false);
        service.list(actor, departmentId, null, null, null, true, null, null, 1, 1);
        verify(jdbc).queryForObject(contains(" and false"), eq(Long.class), any(Object[].class));
    }

    // ------------------------------------------------------------------ what the other parts ask

    @Test
    void theParticipantsCannotBeNotifiedUntilTheImpactIsAssessedAndTheMatrixUpdated() {
        when(jdbc.queryForList(contains("select l.impact_status from ("), eq(String.class), eq(activityId))).thenReturn(List.of("DONE", "PENDING"));
        assertThat(service.notifyBlocker(activityId)).isEqualTo("TRAINING_IMPACT_NOT_ASSESSED");

        when(jdbc.queryForList(contains("select l.impact_status from ("), eq(String.class), eq(activityId))).thenReturn(List.of("DONE", "MATRIX_UPDATE_PENDING"));
        assertThat(service.notifyBlocker(activityId)).isEqualTo("TRAINING_MATRIX_NOT_UPDATED");

        when(jdbc.queryForList(contains("select l.impact_status from ("), eq(String.class), eq(activityId))).thenReturn(List.of("DONE"));
        assertThat(service.notifyBlocker(activityId)).isNull();

        // a training that does not come from a document has no line: nothing stops it
        when(jdbc.queryForList(contains("select l.impact_status from ("), eq(String.class), eq(activityId))).thenReturn(List.of());
        assertThat(service.notifyBlocker(activityId)).isNull();
    }

    /**
     * One definition of "the activity of a revision" and of "begun", shared by the queue (assess, the list of the people) and by the Distribution List of the revision: the latest activity of the
     * revision that is not cancelled and not a child, and the training has begun when its status is past the ones in which the impact can still be assessed.
     */
    @Test
    void theDistributionListAndTheQueueReadTheActivityOfARevisionTheSameWay() {
        String begun = TrainingImpactService.trainingBegunSql();

        assertThat(begun).contains(TrainingImpactService.ACTIVITY_OF_REVISION);
        assertThat(TrainingImpactService.ACTIVITY_OF_REVISION).contains("a.parent_activity_id is null").contains("a.status <> 'CANCELLED'").contains("order by a.created_at desc limit 1");
        // the statuses in which the impact can still be assessed are the only ones that are not "begun"
        assertThat(begun).contains("not in ('PENDING_APPROVAL', 'PLANNED', 'RESERVED')");
        assertThat(TrainingImpactService.BASE).contains("act.status in ('PENDING_APPROVAL', 'PLANNED', 'RESERVED')").doesNotContain("@ASSESSABLE@");
    }

    /** SOP.0003 5.3.4: the training does not go on until every department that needs it has sent Document Control the list of its people. */
    @Test
    void theParticipantsCannotBeNotifiedWhileADepartmentHasNotSentItsList() {
        when(jdbc.queryForList(contains("select l.impact_status from ("), eq(String.class), eq(activityId))).thenReturn(List.of("DONE", "DONE"));
        when(jdbc.queryForList(contains("select l.department_name from ("), eq(String.class), eq(activityId))).thenReturn(List.of("Production"));
        assertThat(service.notifyBlocker(activityId)).isEqualTo("TRAINING_DEPARTMENT_LIST_NOT_SENT");

        when(jdbc.queryForList(contains("select l.department_name from ("), eq(String.class), eq(activityId))).thenReturn(List.of());
        assertThat(service.notifyBlocker(activityId)).isNull();
    }

    @Test
    void theApprovalIsHeldBackInWordsUntilEveryDepartmentHasAssessedAndSentItsList() {
        when(jdbc.queryForList(contains("l.impact_status = 'PENDING'"), eq(String.class), eq(documentId), eq(revisionId))).thenReturn(List.of("Production"));
        when(jdbc.queryForList(contains("and l.list_pending"), eq(String.class), eq(documentId), eq(revisionId))).thenReturn(List.of("Quality Control"));

        List<String> problems = service.readinessProblems(documentId, revisionId);

        assertThat(problems).hasSize(2);
        assertThat(problems.get(0)).contains("Production").contains("have not assessed");
        assertThat(problems.get(1)).contains("Quality Control").contains("list of the people to be trained");
    }

    @Test
    void nothingHoldsTheApprovalBackWhenEveryDepartmentIsDone() {
        assertThat(service.readinessProblems(documentId, revisionId)).isEmpty();
    }

    // ------------------------------------------------------------------ the positions

    private void positionsFixtures(long total) {
        when(jdbc.queryForObject(contains("select count(*) from training_job_roles p"), eq(Long.class), any(Object[].class))).thenReturn(total);
        when(jdbc.queryForList(contains("from training_job_roles p"), any(Object[].class))).thenReturn(List.of(Map.of("id", positionId, "code", "QAS", "name", "QA Specialist", "in_matrix", true)));
    }

    @Test
    void theWorkPositionsAreSearchedSortedAndPagedByTheServer() {
        positionsFixtures(25L);

        Map<String, Object> page = service.positions(actor, lineId, "qa_%", "inMatrix", "desc", 2, 10);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Object[]> args = ArgumentCaptor.forClass(Object[].class);
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).queryForList(sql.capture(), args.capture());
        String last = sql.getAllValues().get(sql.getAllValues().size() - 1);
        assertThat(last).contains("p.is_active and p.department_id = ?").contains("eqms_fold(p.name) like eqms_fold(?)").contains("eqms_fold(coalesce(p.code,'')) like eqms_fold(?)").contains("order by in_matrix desc").endsWith("limit ? offset ?");
        Object[] lastArgs = args.getAllValues().get(args.getAllValues().size() - 1);
        // the document of the line, the department, the escaped search twice, the page size and the offset
        assertThat(lastArgs).hasSize(6);
        assertThat(lastArgs[1]).isEqualTo(departmentId);
        assertThat(lastArgs[2]).isEqualTo("%qa" + "\\" + "_" + "\\" + "%%");
        assertThat(lastArgs[4]).isEqualTo(10);
        assertThat(lastArgs[5]).isEqualTo(10);
        assertThat(page.get("pagination")).isEqualTo(Map.of("page", 2, "limit", 10, "total", 25L, "totalPages", 3L));
    }

    @Test
    void aSortKeyThatIsNotOnTheListFallsBackToTheNameAndNeverReachesTheSql() {
        positionsFixtures(1L);

        service.positions(actor, lineId, null, "p.name; drop table x", "asc", 1, 10);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc, org.mockito.Mockito.atLeastOnce()).queryForList(sql.capture(), any(Object[].class));
        assertThat(sql.getAllValues().get(sql.getAllValues().size() - 1)).contains("order by p.name limit ? offset ?").doesNotContain("drop table");
    }

    @Test
    void thePositionsOfADepartmentAreOnlyForAPersonWhoMayActInIt() {
        positionsFixtures(1L);
        org.mockito.Mockito.doThrow(new SecurityException("TRAINING_SCOPE_DENIED")).when(access).requireScope(actor, departmentId);

        assertThatThrownBy(() -> service.positions(actor, lineId, null, null, null, 1, 10)).isInstanceOf(SecurityException.class);
        verify(jdbc, never()).queryForList(contains("from training_job_roles p"), any(Object[].class));
    }

    // ------------------------------------------------------------------ DEC-TRAINING-2026-12-01-02: the detail of a line, and what the list shows of other departments

    @Test
    void theListShowsTheLinesOfAnotherDepartmentToAPersonWhoMayOnlyLookAndSaysWhichLinesThePersonMayOpen() {
        UUID other = UUID.randomUUID();
        when(access.inScope(actor, departmentId)).thenReturn(true);
        when(access.inScope(actor, other)).thenReturn(false);
        listFixtures(line(other, true, "PENDING", false, false));

        // the person has only the level "own department": the other department can still be chosen in the list, read only
        Map<String, Object> page = service.list(actor, other, null, null, null, null, 1, 10);

        assertThat(data(page)).extracting(r -> r.get("canOpen")).containsExactly(false);
        assertThat(data(page)).extracting(r -> r.get("canAssess")).containsExactly(false);
        verify(access, never()).requireScope(any(), any());
    }

    @Test
    void theListSaysWhichLinesCanBeOpenedTheOwnDepartmentAndEveryDepartmentWithTheAllDepartmentsLevel() {
        UUID other = UUID.randomUUID();
        when(access.inScope(actor, departmentId)).thenReturn(true);
        when(access.inScope(actor, other)).thenReturn(true);

        assertThat(listOf(line(departmentId, true, "DONE", true, false), line(other, true, "DONE", true, false))).extracting(r -> r.get("canOpen")).containsExactly(true, true);
    }

    @Test
    void theDetailOfAnotherDepartmentIsRefusedBeforeAnythingIsRead() {
        org.mockito.Mockito.doThrow(new SecurityException("TRAINING_SCOPE_DENIED")).when(access).requireScope(actor, departmentId);

        assertThatThrownBy(() -> service.detail(actor, lineId)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.assessments(actor, lineId, 1, 10)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.submissions(actor, lineId, 1, 10)).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.assessmentPeople(actor, lineId, UUID.randomUUID())).isInstanceOf(SecurityException.class);
        assertThatThrownBy(() -> service.submissionPeople(actor, lineId, UUID.randomUUID())).isInstanceOf(SecurityException.class);
        verify(jdbc, never()).queryForList(contains("from training_impact_assessments i join app_users"), any(Object[].class));
        verify(jdbc, never()).queryForList(contains("from training_list_submissions s join app_users"), any(Object[].class));
    }

    @Test
    void theDetailSaysWhatThePersonMayDoOnTheLineAndTheAssessmentHistoryIsPagedByTheServer() {
        when(access.has(actor, "training.matrix.manage")).thenReturn(true);
        when(access.departmentOf(actor)).thenReturn(departmentId);
        when(access.inScope(actor, departmentId)).thenReturn(true);
        when(jdbc.queryForObject(contains("select count(*) from training_impact_assessments"), eq(Long.class), any(Object[].class))).thenReturn(25L);
        when(jdbc.queryForList(contains("from training_impact_assessments i join app_users"), any(Object[].class))).thenReturn(List.of());

        Map<String, Object> detail = service.detail(actor, lineId);
        Map<String, Object> history = service.assessments(actor, lineId, 3, 10);

        assertThat(detail.get("canAssess")).isEqualTo(true);
        assertThat(detail.get("canOpen")).isEqualTo(true);
        assertThat(detail.get("nextAction")).isEqualTo("ASSESS");
        assertThat(history.get("pagination")).isEqualTo(Map.of("page", 3, "limit", 10, "total", 25L, "totalPages", 3L));
        verify(jdbc).queryForList(contains("limit ? offset ?"), eq(lineId), eq(null), eq(departmentId), eq(10), eq(20));
    }

    @Test
    void theListThatAnAssessmentReplacesIsKeptBeforeItIsReplaced() {
        service.assess(actor, lineId, request("MATRIX_UPDATE_NEEDED", "Revised", List.of(positionId), null));

        org.mockito.InOrder order = org.mockito.Mockito.inOrder(jdbc);
        order.verify(jdbc).update(contains("insert into training_impact_assessments"), any(Object[].class));
        order.verify(jdbc).update(contains("insert into training_required_people_history"), any(), any(), any(), eq(lineId));
        order.verify(jdbc).update(contains("delete from training_required_people"), eq(lineId), eq(false));
    }

    /** Owner 2026-12-04: a department card waiting for its matrix opens the matrix of that department (the version being prepared before the one in use); never for another department. */
    @Test
    void aCardWaitingForTheMatrixCarriesTheMatrixToOpenOnlyForItsOwnDepartment() {
        UUID other = UUID.randomUUID(), draft = UUID.randomUUID();
        Map<String, Object> waiting = line(departmentId, true, "MATRIX_UPDATE_PENDING", true, false);
        Map<String, Object> elsewhere = line(other, true, "MATRIX_UPDATE_PENDING", true, false);
        Map<String, Object> done = line(departmentId, true, "DONE", true, false);
        when(jdbc.queryForList(contains("l.activity_id = ? order by"), eq(activityId))).thenReturn(List.of(waiting, elsewhere, done));
        when(access.inScope(actor, departmentId)).thenReturn(true);
        when(access.inScope(actor, other)).thenReturn(false);
        when(jdbc.queryForList(contains("case when v.status = 'EFFECTIVE' then 1 else 0 end"), eq(UUID.class), eq(departmentId))).thenReturn(List.of(draft));

        List<Map<String, Object>> lines = service.departmentLines(actor, activityId);

        assertThat(lines.get(0).get("matrixVersionId")).isEqualTo(draft);
        assertThat(lines.get(1).get("matrixVersionId")).isNull();
        assertThat(lines.get(1).get("canOpen")).isEqualTo(false);
        assertThat(lines.get(2).get("matrixVersionId")).isNull();
    }
}
