package com.eqms.service;

import com.eqms.entity.Department;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.RevisionStatusDefinition;
import com.eqms.entity.UserAccount;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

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
 * The Distribution List of a document: the department of the document is always on it; it is changed freely until the approval is completed, then departments can only be added, with a reason; a
 * department that has assessed cannot be taken off; a revision takes the list the document carries, else a copy of the list of the revision before.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class DocumentDistributionServiceTest {

    @Mock JdbcTemplate jdbc;
    @Mock DocumentAuthorizationService documents;
    @Mock AuditTrailService audit;
    @Mock EntityManager entityManager;
    @Mock TrainingRevisionHooks hooks;

    private final UUID documentId = UUID.randomUUID();
    private final UUID revisionId = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID();
    private final UUID production = UUID.randomUUID();
    private final UUID control = UUID.randomUUID();
    private final UserAccount actor = mock(UserAccount.class);
    private final DocumentRecord document = mock(DocumentRecord.class);
    private final DocumentRevisionRecord revision = mock(DocumentRevisionRecord.class);
    private DocumentDistributionService service;

    private void status(String code) {
        RevisionStatusDefinition status = mock(RevisionStatusDefinition.class);
        when(status.getCode()).thenReturn(code);
        when(revision.getStatus()).thenReturn(status);
    }

    private Map<String, Object> row(UUID department, String name, boolean locked) {
        Map<String, Object> row = new HashMap<>();
        row.put("id", UUID.randomUUID());
        row.put("department_id", department);
        row.put("locked", locked);
        row.put("name", name);
        return row;
    }

    @BeforeEach
    void setUp() {
        service = new DocumentDistributionService(jdbc, documents, audit);
        ReflectionTestUtils.setField(service, "entityManager", entityManager);
        ReflectionTestUtils.setField(service, "trainingHooks", hooks);
        when(actor.getId()).thenReturn(UUID.randomUUID());
        Department department = mock(Department.class);
        when(department.getId()).thenReturn(owner);
        when(document.getId()).thenReturn(documentId);
        when(document.getDepartment()).thenReturn(department);
        when(document.getDocumentNumber()).thenReturn("SOP.10500");
        when(document.isTemplate()).thenReturn(false);
        when(revision.getId()).thenReturn(revisionId);
        when(revision.getDocument()).thenReturn(document);
        when(revision.getRevisionNumber()).thenReturn("0.0.1");
        when(entityManager.find(DocumentRevisionRecord.class, revisionId)).thenReturn(revision);
        when(jdbc.queryForObject(contains("from departments where id = ? and is_active"), eq(Integer.class), any())).thenReturn(1);
        when(jdbc.queryForList(contains("select name from departments where id = ?"), eq(String.class), any())).thenReturn(List.of("Production"));
        when(documents.canManageDistributionList(actor)).thenReturn(true);
    }

    @Test
    void theDepartmentOfTheDocumentIsAlwaysOnTheListAndLocked() {
        List<UUID> added = service.replaceForDocument(actor, document, List.of(production));

        assertThat(added).hasSize(2);
        verify(jdbc).update(contains("insert into document_distribution"), any(), eq(documentId), eq(null), eq(owner), eq(true), any(), eq(null));
        verify(jdbc).update(contains("insert into document_distribution"), any(), eq(documentId), eq(null), eq(production), eq(false), any(), eq(null));
        verify(audit).logAs(eq(actor), eq("DOCUMENT"), eq("SOP.10500"), eq(documentId), eq("DISTRIBUTION_LIST_CHANGED"), any(), any(), contains("2 change(s)"), any());
    }

    @Test
    void aTemplateHasNoDistributionList() {
        when(document.isTemplate()).thenReturn(true);

        assertThat(service.replaceForDocument(actor, document, List.of(production))).isEmpty();
        verify(jdbc, never()).update(contains("insert into document_distribution"), any(Object[].class));
    }

    @Test
    void aDepartmentThatDoesNotExistOrIsNotActiveIsRefused() {
        when(jdbc.queryForObject(contains("from departments where id = ? and is_active"), eq(Integer.class), eq(production))).thenReturn(0);

        assertThatThrownBy(() -> service.replaceForDocument(actor, document, List.of(production))).isInstanceOf(IllegalArgumentException.class);
        verify(jdbc, never()).update(contains("insert into document_distribution"), any(Object[].class));
    }

    @Test
    void aDepartmentThatHasAssessedCannotBeTakenOffTheList() {
        status("PENDING_REVIEW");
        when(documents.canManageDistributionList(actor)).thenReturn(true);
        Map<String, Object> mine = row(owner, "Quality Assurance", true);
        Map<String, Object> theirs = row(production, "Production", false);
        when(jdbc.queryForList(contains("from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ?"), eq(documentId), eq(revisionId))).thenReturn(List.of(mine, theirs));
        when(jdbc.queryForObject(contains("from training_impact_assessments where distribution_id = ?"), eq(Integer.class), eq(theirs.get("id")))).thenReturn(1);

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner), null)).isInstanceOf(IllegalStateException.class).hasMessageContaining("Production").hasMessageContaining("already assessed");
        verify(jdbc, never()).update(contains("delete from document_distribution"), any(Object[].class));
    }

    @Test
    void aDepartmentThatHasNotAssessedCanBeTakenOffBeforeTheApprovalIsCompleted() {
        status("PENDING_APPROVAL");
        Map<String, Object> mine = row(owner, "Quality Assurance", true);
        Map<String, Object> theirs = row(production, "Production", false);
        when(jdbc.queryForList(contains("from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ?"), eq(documentId), eq(revisionId))).thenReturn(List.of(mine, theirs));
        when(jdbc.queryForObject(contains("from training_impact_assessments where distribution_id = ?"), eq(Integer.class), any())).thenReturn(0);

        service.replaceForRevision(actor, revisionId, List.of(owner), null);

        verify(jdbc).update(contains("delete from document_distribution where id = ?"), eq(theirs.get("id")));
    }

    @Test
    void afterTheApprovalADepartmentCanOnlyBeAddedAndNeedsAReason() {
        status("PENDING_TRAINING");
        Map<String, Object> mine = row(owner, "Quality Assurance", true);
        when(jdbc.queryForList(contains("from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ?"), eq(documentId), eq(revisionId))).thenReturn(List.of(mine));

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner, control), " ")).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("reason is required");

        service.replaceForRevision(actor, revisionId, List.of(owner, control), "Document Control must also learn it");

        verify(jdbc).update(contains("insert into document_distribution"), any(), eq(documentId), eq(revisionId), eq(control), eq(false), any(), eq("Document Control must also learn it"));
        // the departments added are told
        verify(hooks).onDistributionChanged(eq(documentId), eq(revisionId), any(), eq(actor));
    }

    @Test
    void afterTheApprovalNothingCanBeTakenOff() {
        status("PENDING_TRAINING");
        Map<String, Object> mine = row(owner, "Quality Assurance", true);
        Map<String, Object> theirs = row(production, "Production", false);
        when(jdbc.queryForList(contains("from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ?"), eq(documentId), eq(revisionId))).thenReturn(List.of(mine, theirs));

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner), "Not needed")).isInstanceOf(IllegalStateException.class).hasMessageContaining("cannot be taken off");
    }

    /** The list of the people is settled before the training begins: once it has, nobody can add a department, even in Pending Training and even with the permission. */
    @Test
    void onceTheTrainingHasBegunTheListIsReadOnlyEvenInPendingTraining() {
        status("PENDING_TRAINING");
        when(jdbc.queryForObject(contains("from training_activities a where a.revision_id = ?"), eq(Boolean.class), eq(revisionId))).thenReturn(true);

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner, control), "Late department")).isInstanceOf(AccessDeniedException.class);
        verify(jdbc, never()).update(contains("insert into document_distribution"), any(Object[].class));
    }

    @Test
    void beforeTheTrainingBeginsAPendingTrainingRevisionStillTakesADepartment() {
        status("PENDING_TRAINING");
        when(jdbc.queryForObject(contains("from training_activities a where a.revision_id = ?"), eq(Boolean.class), eq(revisionId))).thenReturn(false);
        Map<String, Object> mine = row(owner, "Quality Assurance", true);
        when(jdbc.queryForList(contains("from document_distribution dd join departments d on d.id = dd.department_id where dd.document_id = ?"), eq(documentId), eq(revisionId))).thenReturn(List.of(mine));

        service.replaceForRevision(actor, revisionId, List.of(owner, control), "Document Control must also learn it");

        verify(jdbc).update(contains("insert into document_distribution"), any(), eq(documentId), eq(revisionId), eq(control), eq(false), any(), eq("Document Control must also learn it"));
    }

    @Test
    void aFinalRevisionHasAReadOnlyList() {
        status("EFFECTIVE");

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner, control), "r")).isInstanceOf(AccessDeniedException.class);
    }

    /** Only a person who holds the permission to manage the Distribution List changes it: the Author and a Co-Author of the draft do not, whatever the status. */
    @Test
    void theAuthorOfTheDraftCannotChangeTheListOnlyTheHolderOfTheDistributionPermissionCan() {
        status("DRAFT");
        when(documents.canManageDistributionList(actor)).thenReturn(false);
        when(documents.canEditDraftRevision(actor, revision)).thenReturn(true);
        when(documents.canEditInitialDocumentDraft(actor, document)).thenReturn(true);

        assertThat(service.mayChange(actor)).isFalse();
        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner, control), null)).isInstanceOf(AccessDeniedException.class);

        when(documents.canManageDistributionList(actor)).thenReturn(true);
        assertThat(service.mayChange(actor)).isTrue();
    }

    @Test
    void aPersonWhoMayNeitherEditTheDraftNorManageTheWorkspaceCannotChangeTheList() {
        status("DRAFT");
        when(documents.canManageDistributionList(actor)).thenReturn(false);
        when(documents.canEditDraftRevision(actor, revision)).thenReturn(false);

        assertThatThrownBy(() -> service.replaceForRevision(actor, revisionId, List.of(owner, control), null)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void aRevisionTakesTheListTheDocumentCarries() {
        when(jdbc.queryForObject(contains("from document_distribution where revision_id = ?"), eq(Integer.class), eq(revisionId))).thenReturn(0);
        when(jdbc.queryForObject(contains("where document_id = ? and revision_id is null"), eq(Integer.class), eq(documentId))).thenReturn(2);

        service.attachToRevision(document, revision, actor);

        verify(jdbc).update(contains("update document_distribution set revision_id = ? where document_id = ? and revision_id is null"), eq(revisionId), eq(documentId));
        verify(jdbc).update(contains("update document_distribution set locked = true where revision_id = ? and department_id = ?"), eq(revisionId), eq(owner));
    }

    @Test
    void aLaterRevisionGetsACopyOfTheListOfTheRevisionBefore() {
        UUID before = UUID.randomUUID();
        when(jdbc.queryForObject(contains("from document_distribution where revision_id = ?"), eq(Integer.class), eq(revisionId))).thenReturn(0);
        when(jdbc.queryForObject(contains("where document_id = ? and revision_id is null"), eq(Integer.class), eq(documentId))).thenReturn(0);
        when(jdbc.queryForList(contains("select dd.revision_id from document_distribution dd join document_revisions r"), eq(UUID.class), eq(documentId), eq(revisionId))).thenReturn(List.of(before));

        service.attachToRevision(document, revision, actor);

        verify(jdbc).update(contains("select gen_random_uuid(), document_id, ?, department_id, locked, ?, 'Copied from the previous revision' from document_distribution where revision_id = ?"), eq(revisionId), any(), eq(before));
    }

    @Test
    void aRevisionThatAlreadyHasItsListIsLeftAlone() {
        when(jdbc.queryForObject(contains("from document_distribution where revision_id = ?"), eq(Integer.class), eq(revisionId))).thenReturn(3);

        service.attachToRevision(document, revision, actor);

        verify(jdbc, never()).update(contains("update document_distribution set revision_id"), any(Object[].class));
        verify(jdbc, never()).update(contains("insert into document_distribution"), any(Object[].class));
    }
}
