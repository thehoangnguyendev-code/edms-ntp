package com.eqms.service.training;

import com.eqms.entity.Department;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.service.DocumentDistributionService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The door between Document Control and Training after the Distribution List (DEC-TRAINING-2026-11-28): the heads of the departments are told at the Save after the first one, at the creation of
 * the revision and, stronger, when the revision waits for its approval; the approval is held back until every department has assessed and sent its list; whether the revision requires training
 * follows from the assessments, and the training (its number, its activity) is made when a department needs it.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TrainingDocumentImpactAnnouncementTest {

    @Mock JdbcTemplate jdbc;
    @Mock TrainingStore store;
    @Mock TrainingNumberService numbers;
    @Mock TrainingSettingsService settings;
    @Mock TrainingLegacyEvidenceService legacyEvidence;
    @Mock EntityManager entityManager;
    @Mock TrainingImpactService impacts;
    @Mock TrainingImpactNotices notices;
    @Mock DocumentDistributionService distribution;

    private final UUID documentId = UUID.randomUUID();
    private final UUID revisionId = UUID.randomUUID();
    private final UUID activityId = UUID.randomUUID();
    private final UUID line = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);
    private final DocumentRecord document = mock(DocumentRecord.class);
    private final DocumentRevisionRecord revision = mock(DocumentRevisionRecord.class);
    private TrainingDocumentIntegrationService service;

    @BeforeEach
    void setUp() {
        service = new TrainingDocumentIntegrationService(jdbc, store, numbers, settings, legacyEvidence);
        ReflectionTestUtils.setField(service, "entityManager", entityManager);
        ReflectionTestUtils.setField(service, "impacts", impacts);
        ReflectionTestUtils.setField(service, "impactNotices", notices);
        ReflectionTestUtils.setField(service, "distribution", distribution);
        when(settings.documentTrainingDaysDefault()).thenReturn(10);
        when(document.getId()).thenReturn(documentId);
        when(document.isTemplate()).thenReturn(false);
        when(revision.getId()).thenReturn(revisionId);
        when(revision.getDocument()).thenReturn(document);
        when(jdbc.queryForObject(contains("select count(*) from document_revisions where document_id=?"), eq(Integer.class), eq(documentId))).thenReturn(0);
        when(impacts.unassessedLines(documentId, null)).thenReturn(List.of(line));
        when(impacts.unassessedLines(documentId, revisionId)).thenReturn(List.of(line));
    }

    // ------------------------------------------------------------------ a document

    @Test
    void aTrainingNumberCannotBeTypedWhenADocumentIsSavedForItIsIssuedWhenADepartmentNeedsTraining() {
        assertThatThrownBy(() -> service.onDocumentSaved(document, actor, "TRN/QA/26-001")).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("issued when a department needs training");
        service.onDocumentSaved(document, actor, null);
        service.onDocumentSaved(document, actor, " ");

        verify(store, never()).pendingByDocument(any());
    }

    @Test
    void theSaveAfterTheOneThatCreatedTheDraftTellsTheHeadsOfTheListBeforeAnyRevisionExists() {
        service.onDocumentDraftSaved(document, actor);

        verify(notices).required(List.of(line));
    }

    @Test
    void aDocumentThatAlreadyHasARevisionIsToldAtTheRevisionNotAtTheSave() {
        when(jdbc.queryForObject(contains("select count(*) from document_revisions where document_id=?"), eq(Integer.class), eq(documentId))).thenReturn(1);

        service.onDocumentDraftSaved(document, actor);

        verify(notices, never()).required(anyCollection());
    }

    @Test
    void aTemplateTellsNobody() {
        when(document.isTemplate()).thenReturn(true);

        service.onDocumentDraftSaved(document, actor);

        verify(notices, never()).required(anyCollection());
    }

    // ------------------------------------------------------------------ a revision

    @Test
    void theCreationOfARevisionGivesItTheListAndTellsTheDepartmentsThatWereNotToldBefore() {
        service.onRevisionCreated(revision, actor);

        verify(distribution).attachToRevision(document, revision, actor);
        verify(notices).required(List.of(line));
    }

    @Test
    void aDepartmentThatAlreadyNeededTrainingMadeTheActivityOfTheDraftAndTheRevisionTakesIt() {
        Map<String, Object> pending = new HashMap<>();
        pending.put("id", activityId);
        pending.put("training_number", "TRN/QA/26-001");
        pending.put("status", "RESERVED");
        when(store.pendingByDocument(documentId)).thenReturn(Optional.of(pending));
        when(revision.getRevisionNumber()).thenReturn("0.0.1");

        service.onRevisionCreated(revision, actor);

        verify(revision).setTrainingActivityId(activityId);
        verify(revision).setRequiresTraining(true);
        verify(revision).setTrainingPeriodDays(10);
        verify(jdbc).update(contains("update training_activities set revision_id=?"), eq(revisionId), eq("0.0.1"), eq(10), eq(activityId));
    }

    @Test
    void aRevisionWithoutAnActivityStaysAsItIsAndNoNumberIsIssued() {
        when(store.pendingByDocument(documentId)).thenReturn(Optional.empty());

        service.onRevisionCreated(revision, actor);

        verify(revision, never()).setRequiresTraining(true);
        verify(numbers, never()).issueRoot(any());
    }

    @Test
    void aLegacyImportCarriesWhatThePaperSaysAndGetsNoList() {
        when(revision.getTrainingOrigin()).thenReturn(TrainingDocumentIntegrationService.ORIGIN_LEGACY);

        service.onRevisionCreated(revision, actor);

        verify(distribution, never()).attachToRevision(any(), any(), any());
    }

    @Test
    void theRevisionThatWaitsForItsApprovalGetsTheStrongerReminderForTheDepartmentsThatDidNotAssess() {
        service.onRevisionStatusChanged(revision, "PENDING_REVIEW", "PENDING_APPROVAL", actor);

        verify(notices).blocking(List.of(line));
    }

    // ------------------------------------------------------------------ the approval

    @Test
    void theApprovalCannotBeCompletedWhileADepartmentHasNotAssessedOrSentItsList() {
        when(impacts.readinessProblems(documentId, revisionId)).thenReturn(List.of("The department(s) Production have not assessed the impact of this document on the training matrix (SOP.0003 5.3.1)."));

        assertThatThrownBy(() -> service.requireDistributionReady(revision)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Production").hasMessageContaining("The approval cannot be completed until they have.");
    }

    @Test
    void theApprovalGoesOnWhenEveryDepartmentIsDone() {
        when(impacts.readinessProblems(documentId, revisionId)).thenReturn(List.of());

        service.requireDistributionReady(revision);
    }

    @Test
    void theRevisionRequiresTrainingWhenADepartmentNeedsItAndNotOtherwise() {
        when(jdbc.queryForObject(contains("select count(*) from document_distribution where revision_id = ?"), eq(Integer.class), eq(revisionId))).thenReturn(2);
        when(store.byRevision(revisionId)).thenReturn(Optional.of(Map.of("id", activityId)));
        when(impacts.anyNeedsTraining(documentId, revisionId)).thenReturn(true);

        service.settleRequiresTraining(revision);
        verify(revision).setRequiresTraining(true);
        verify(revision).setTrainingPeriodDays(10);

        when(impacts.anyNeedsTraining(documentId, revisionId)).thenReturn(false);
        service.settleRequiresTraining(revision);
        verify(revision).setRequiresTraining(false);
        verify(revision).setTrainingPeriodDays(null);
    }

    @Test
    void aRevisionWithoutAListIsLeftAsItIs() {
        when(jdbc.queryForObject(contains("select count(*) from document_distribution where revision_id = ?"), eq(Integer.class), eq(revisionId))).thenReturn(0);

        service.settleRequiresTraining(revision);

        verify(revision, never()).setRequiresTraining(false);
        verify(revision, never()).setRequiresTraining(true);
    }

    // ------------------------------------------------------------------ the training that the assessments ask for

    @Test
    void whenADepartmentNeedsTrainingTheActivityAndTheNumberAreMadeOnce() {
        Department department = mock(Department.class);
        UUID departmentId = UUID.randomUUID();
        when(department.getId()).thenReturn(departmentId);
        when(document.getDepartment()).thenReturn(department);
        when(document.getDocumentNumber()).thenReturn("SOP.10500");
        when(document.getDocumentName()).thenReturn("Cleaning");
        when(entityManager.find(DocumentRecord.class, documentId)).thenReturn(document);
        when(impacts.anyNeedsTraining(documentId, null)).thenReturn(true);
        when(numbers.issueRoot(departmentId)).thenReturn(new TrainingNumberService.Issued("TRN/QA/26-007", 2026, 7, "QA"));
        Map<String, Object> created = new HashMap<>(Map.of("id", activityId, "training_number", "TRN/QA/26-007", "status", "RESERVED"));
        when(store.pendingByDocument(documentId)).thenReturn(Optional.empty(), Optional.of(created));
        when(store.activity(any())).thenReturn(Optional.of(created));

        UUID made = service.refreshTraining(documentId, null, actor);

        assertThat(made).isEqualTo(activityId);
        verify(numbers).issueRoot(departmentId);
        verify(jdbc).update(contains("update documents set requires_training = ?"), eq(true), eq(10), eq(documentId));
    }

    @Test
    void whenNoDepartmentNeedsTrainingAnyMoreTheActivityThatHasNotOpenedIsCancelled() {
        when(entityManager.find(DocumentRecord.class, documentId)).thenReturn(document);
        when(impacts.anyNeedsTraining(documentId, revisionId)).thenReturn(false);
        Map<String, Object> reserved = new HashMap<>(Map.of("id", activityId, "status", "RESERVED"));
        when(store.byRevision(revisionId)).thenReturn(Optional.of(reserved));

        UUID made = service.refreshTraining(documentId, revisionId, actor);

        assertThat(made).isNull();
        verify(store).cancel(eq(reserved), contains("No department of the Distribution List needs training"), eq(actor));
        verify(jdbc).update(contains("update document_revisions set training_activity_id = null"), eq(revisionId));
        verify(jdbc).update(contains("update document_revisions set requires_training = ?"), eq(false), eq(null), eq(revisionId));
    }

    @Test
    void aTrainingThatHasStartedIsNotCancelledByALaterAssessment() {
        when(entityManager.find(DocumentRecord.class, documentId)).thenReturn(document);
        when(impacts.anyNeedsTraining(documentId, revisionId)).thenReturn(false);
        Map<String, Object> started = new HashMap<>(Map.of("id", activityId, "status", "IN_PROGRESS"));
        when(store.byRevision(revisionId)).thenReturn(Optional.of(started));

        UUID made = service.refreshTraining(documentId, revisionId, actor);

        assertThat(made).isEqualTo(activityId);
        verify(store, never()).cancel(any(), any(), any());
    }
}
