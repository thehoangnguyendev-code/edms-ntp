package com.eqms;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.AuditLogChangeRepository;
import com.eqms.repository.AuditLogRepository;
import com.eqms.repository.ControlledCopyDistributionBatchRepository;
import com.eqms.repository.ControlledCopyRepository;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import com.eqms.service.UncontrolledCopyService;
import com.eqms.service.DocumentAuthorizationService;
import com.eqms.service.PermissionEvaluationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.access.AccessDeniedException;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * The Audit Trail tab on a Document/Revision detail view is folded into detail-view access: there
 * is no separate documents.document.view_audit or global audit.view permission anymore.
 * getByEntity(...)/requireEntityAuditView delegates entirely to
 * {@link DocumentAuthorizationService#requireCanViewDocument} /
 * {@link DocumentAuthorizationService#requireCanViewRevision}, the same check the detail page
 * itself uses -- this file locks that contract in for getByEntity, which had zero prior coverage.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AuditTrailServiceTest {

    @Mock private AuditLogRepository auditLogRepository;
    @Mock private AuditLogChangeRepository auditLogChangeRepository;
    @Mock private CurrentUserService currentUserService;
    @Mock private UserAccountRepository userAccountRepository;
    @Mock private DocumentRecordRepository documentRecordRepository;
    @Mock private DocumentRevisionRepository documentRevisionRepository;
    @Mock private ControlledCopyRepository controlledCopyRepository;
    @Mock private ControlledCopyDistributionBatchRepository controlledCopyDistributionBatchRepository;
    @Mock private com.eqms.repository.ControlledCopyExpiryLimitRepository controlledCopyExpiryLimitRepository;
    @Mock private PermissionEvaluationService permissionEvaluationService;
    @Mock private DocumentAuthorizationService documentAuthorizationService;

    private AuditTrailService service;

    private UserAccount user;
    private UUID entityId;

    @BeforeEach
    void setUp() {
        user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setStatus(UserStatus.Active);
        entityId = UUID.randomUUID();

        ObjectProvider<DocumentAuthorizationService> provider = new ObjectProvider<>() {
            @Override
            public DocumentAuthorizationService getObject() {
                return documentAuthorizationService;
            }

            @Override
            public DocumentAuthorizationService getObject(Object... args) {
                return documentAuthorizationService;
            }

            @Override
            public DocumentAuthorizationService getIfAvailable() {
                return documentAuthorizationService;
            }

            @Override
            public DocumentAuthorizationService getIfUnique() {
                return documentAuthorizationService;
            }
        };

        service = new AuditTrailService(
                auditLogRepository,
                auditLogChangeRepository,
                currentUserService,
                userAccountRepository,
                documentRecordRepository,
                documentRevisionRepository,
                controlledCopyRepository,
                controlledCopyDistributionBatchRepository,
                controlledCopyExpiryLimitRepository,
                permissionEvaluationService,
                provider
        );

        // Field-injected in the application; the snapshot of the signing user looks up the user's access profile names.
        com.eqms.repository.UserAccessProfileRepository userAccessProfileRepository = org.mockito.Mockito.mock(com.eqms.repository.UserAccessProfileRepository.class);
        when(userAccessProfileRepository.findByUserId(any())).thenReturn(java.util.List.of());
        org.springframework.test.util.ReflectionTestUtils.setField(service, "userAccessProfileRepository", userAccessProfileRepository);

        org.springframework.test.util.ReflectionTestUtils.setField(service, "references", org.mockito.Mockito.mock(com.eqms.service.AuditReferences.class));

        when(currentUserService.requireCurrentUser()).thenReturn(user);
        when(auditLogRepository.findAllByNormalizedEntityTypeAndEntityId(anyString(), any())).thenReturn(java.util.List.of());
    }

    @Test
    void revision_getByEntity_allowedWhenCanViewRevision() {
        DocumentRevisionRecord revision = new DocumentRevisionRecord();
        revision.setId(entityId);
        when(documentRevisionRepository.findById(entityId)).thenReturn(Optional.of(revision));

        service.getByEntity("REVISION", entityId);

        // No permission is ever consulted directly here -- the object-scope check is the only gate.
        verify(documentAuthorizationService).requireCanViewRevision(user, revision);
    }

    @Test
    void pagedRevisionHistoryUsesTheSameObjectGateWithoutGlobalAuditView() {
        DocumentRevisionRecord revision = new DocumentRevisionRecord();
        revision.setId(entityId);
        when(documentRevisionRepository.findById(entityId)).thenReturn(Optional.of(revision));
        when(auditLogRepository.findAll(org.mockito.ArgumentMatchers.<org.springframework.data.jpa.domain.Specification<com.eqms.entity.AuditLog>>any(),
                org.mockito.ArgumentMatchers.any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(org.springframework.data.domain.Page.empty());
        service.getEntityPage("REVISION", entityId, false, "search", "All", null, null, null, null, "timestamp", "desc", 1, 10);
        verify(documentAuthorizationService).requireCanViewRevision(user, revision);
        org.mockito.Mockito.verifyNoInteractions(permissionEvaluationService);
    }

    @Test
    void pagedRevisionHistoryFailsClosedBeforeRunningTheQuery() {
        DocumentRevisionRecord revision = new DocumentRevisionRecord();
        revision.setId(entityId);
        when(documentRevisionRepository.findById(entityId)).thenReturn(Optional.of(revision));
        doThrow(new AccessDeniedException("Revision access denied")).when(documentAuthorizationService).requireCanViewRevision(user, revision);
        assertThatThrownBy(() -> service.getEntityPage("REVISION", entityId, false, null, "All", null, null, null, null, "timestamp", "desc", 1, 10))
                .isInstanceOf(AccessDeniedException.class);
        org.mockito.Mockito.verifyNoInteractions(auditLogRepository);
    }

    @Test
    void revision_getByEntity_deniedWhenCannotViewRevision() {
        DocumentRevisionRecord revision = new DocumentRevisionRecord();
        revision.setId(entityId);
        when(documentRevisionRepository.findById(entityId)).thenReturn(Optional.of(revision));
        doThrow(new AccessDeniedException("Revision access denied"))
                .when(documentAuthorizationService).requireCanViewRevision(user, revision);

        assertThatThrownBy(() -> service.getByEntity("REVISION", entityId))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void document_getByEntity_allowedWhenCanViewDocument() {
        DocumentRecord document = new DocumentRecord();
        document.setId(entityId);
        when(documentRecordRepository.findById(entityId)).thenReturn(Optional.of(document));

        service.getByEntity("DOCUMENT", entityId);

        verify(documentAuthorizationService).requireCanViewDocument(user, document);
    }

    @Test
    void document_getByEntity_deniedWhenCannotViewDocument() {
        DocumentRecord document = new DocumentRecord();
        document.setId(entityId);
        when(documentRecordRepository.findById(entityId)).thenReturn(Optional.of(document));
        doThrow(new AccessDeniedException("Document access denied"))
                .when(documentAuthorizationService).requireCanViewDocument(user, document);

        assertThatThrownBy(() -> service.getByEntity("DOCUMENT", entityId))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void document_getByEntity_deniedWhenDocumentNotFound() {
        when(documentRecordRepository.findById(entityId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getByEntity("DOCUMENT", entityId))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(true).isTrue();
    }

    /** Owner 2026-12-04: the Audit Trail tab of a Document Impact Assessment line reads its document's entries; whoever may open that line reads them, others stay refused. */
    @Test
    void document_auditTabOfAnImpactLineFollowsTheLine() {
        DocumentRecord document = new DocumentRecord();
        document.setId(entityId);
        when(documentRecordRepository.findById(entityId)).thenReturn(Optional.of(document));
        doThrow(new AccessDeniedException("Document access denied")).when(documentAuthorizationService).requireCanViewDocument(user, document);
        com.eqms.service.training.TrainingImpactService lines = org.mockito.Mockito.mock(com.eqms.service.training.TrainingImpactService.class);
        ObjectProvider<com.eqms.service.training.TrainingImpactService> provider = new ObjectProvider<>() {
            @Override public com.eqms.service.training.TrainingImpactService getObject() { return lines; }
            @Override public com.eqms.service.training.TrainingImpactService getObject(Object... args) { return lines; }
            @Override public com.eqms.service.training.TrainingImpactService getIfAvailable() { return lines; }
            @Override public com.eqms.service.training.TrainingImpactService getIfUnique() { return lines; }
        };
        org.springframework.test.util.ReflectionTestUtils.setField(service, "trainingImpactService", provider);

        when(lines.canOpenALineOf(user, entityId)).thenReturn(false);
        assertThatThrownBy(() -> service.getByEntity("DOCUMENT", entityId)).isInstanceOf(AccessDeniedException.class);

        when(lines.canOpenALineOf(user, entityId)).thenReturn(true);
        service.getByEntity("DOCUMENT", entityId);
    }

    // ---- owner rule 2026-11-07: whoever may open a screen may read the Audit Trail tab it carries ----------------------------

    private void uncontrolledCopyAccess(boolean canOpen) {
        UncontrolledCopyService uncontrolled = org.mockito.Mockito.mock(UncontrolledCopyService.class);
        when(uncontrolled.canViewAudit(user, entityId)).thenReturn(canOpen);
        ObjectProvider<UncontrolledCopyService> provider = new ObjectProvider<>() {
            @Override public UncontrolledCopyService getObject() { return uncontrolled; }
            @Override public UncontrolledCopyService getObject(Object... args) { return uncontrolled; }
            @Override public UncontrolledCopyService getIfAvailable() { return uncontrolled; }
            @Override public UncontrolledCopyService getIfUnique() { return uncontrolled; }
        };
        org.springframework.test.util.ReflectionTestUtils.setField(service, "uncontrolledCopyService", provider);
    }

    @Test
    void uncontrolledCopy_auditTabFollowsTheScreen() {
        uncontrolledCopyAccess(true);
        service.getByEntity("Uncontrolled Copy", entityId);

        uncontrolledCopyAccess(false);
        assertThatThrownBy(() -> service.getByEntity("Uncontrolled Copy", entityId)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void accessProfile_auditTabNeedsOnlyThePermissionToOpenTheScreen_notTheGlobalAuditPermission() {
        when(permissionEvaluationService.hasAnyPermission(user, "security.access_profiles.view", "security.access_profiles.update", "security.access_profiles.assign")).thenReturn(true);

        service.getByEntity("ACCESS_PROFILE", entityId);
        verify(permissionEvaluationService, never()).hasAnyPermission(eq(user), eq("audit.view"), any(String.class), any(String.class));
    }

    @Test
    void accessProfile_auditTabIsClosedToSomeoneWhoCannotOpenTheScreen() {
        assertThatThrownBy(() -> service.getByEntity("ACCESS_PROFILE", entityId)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void configurationPage_historyFollowsThatPageOfConfiguration_notTheGlobalAuditPermission() {
        for (String type : new String[] {"SYSTEM_CONFIGURATION_GENERAL", "SYSTEM_CONFIGURATION_SECURITY", "SYSTEM_CONFIGURATION_NOTIFICATIONS", "SYSTEM_CONFIGURATION_INTEGRATIONS",
                "SYSTEM_CONFIGURATION_PREVIEW_FILE", "SYSTEM_CONFIGURATION_IMAGE_WATERMARK", "SYSTEM_CONFIGURATION_NAVIGATION_LABELS", "SYSTEM_CONFIGURATION_FEATURES"}) {
            assertThatThrownBy(() -> service.getByEntity(type, entityId)).as(type).isInstanceOf(AccessDeniedException.class);
        }
        // V806: the History tab of a page belongs to that page - the View permission of Security opens the history of Security and of no other page
        when(permissionEvaluationService.hasAnyPermission(user, "settings.config_security.view", "settings.config_security.manage")).thenReturn(true);

        service.getByEntity("SYSTEM_CONFIGURATION_SECURITY", entityId);
        assertThatThrownBy(() -> service.getByEntity("SYSTEM_CONFIGURATION_GENERAL", entityId)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.getByEntity("SYSTEM_CONFIGURATION_INTEGRATIONS", entityId)).isInstanceOf(AccessDeniedException.class);
        verify(permissionEvaluationService, never()).hasAnyPermission(eq(user), eq("audit.view"), any(String.class), any(String.class));
    }

    /** DEC-UI-2026-12-03-10: the page Navigation Labels was removed with its permissions; the records written under it stay readable with the View permission of General. */
    @Test
    void removedNavigationLabelsPage_itsHistoryIsReadWithTheGeneralViewPermission() {
        assertThatThrownBy(() -> service.getByEntity("SYSTEM_CONFIGURATION_NAVIGATION_LABELS", entityId)).isInstanceOf(AccessDeniedException.class);
        when(permissionEvaluationService.hasAnyPermission(user, "settings.config_general.view")).thenReturn(true);
        service.getByEntity("SYSTEM_CONFIGURATION_NAVIGATION_LABELS", entityId);
    }

    @Test
    void permissionSet_auditTabFollowsThePermissionSetScreen() {
        assertThatThrownBy(() -> service.getByEntity("PERMISSION_SET", entityId)).isInstanceOf(AccessDeniedException.class);
        when(permissionEvaluationService.hasAnyPermission(user, "security.permission_sets.view", "security.permission_sets.update")).thenReturn(true);
        service.getByEntity("PERMISSION_SET", entityId);
    }

    @Test
    void restoreRequest_auditTabFollowsTheBackupModulePermission() {
        assertThatThrownBy(() -> service.getByEntity("BACKUP_RESTORE", entityId)).isInstanceOf(AccessDeniedException.class);
        when(permissionEvaluationService.hasAnyPermission(user, "backup.module.view")).thenReturn(true);
        service.getByEntity("BACKUP_RESTORE", entityId);
    }

    @Test
    void anUnknownKindOfRecord_needsTheGlobalAuditPermission_andIsNoLongerReadAsARevision() {
        assertThatThrownBy(() -> service.getByEntity("SOMETHING_ELSE", entityId))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessageContaining("Audit trail view permission required");
        verifyNoInteractions(documentRevisionRepository);

        when(permissionEvaluationService.hasAnyPermission(eq(user), eq("audit.view"), eq("audittrail.module.view"), eq("VIEW_AUDIT_TRAIL"))).thenReturn(true);
        service.getByEntity("SOMETHING_ELSE", entityId);
    }

    @Test
    void aReasonThePersonTypedIsStoredApartFromTheSystemComment() {
        service.logAsWithUserReason(user, "SETTINGS", "Cancel test", entityId, "CANCEL", "DRAFT", "CLOSED_CANCELLED",
                "System wrote this comment", "  What the person typed  ", null, null);

        org.mockito.ArgumentCaptor<com.eqms.entity.AuditLog> saved = org.mockito.ArgumentCaptor.forClass(com.eqms.entity.AuditLog.class);
        org.mockito.Mockito.verify(auditLogRepository).save(saved.capture());
        assertThat(saved.getValue().getUserReason()).isEqualTo("What the person typed");
        assertThat(saved.getValue().getComment()).isEqualTo("System wrote this comment");
    }

    @Test
    void anEventWithNoTypedReasonKeepsTheUserReasonEmpty_evenWhenTheSystemCommentIsStored() {
        service.logAs(user, "SETTINGS", "Update test", entityId, "UPDATE", "DRAFT", "DRAFT", "Document draft updated | Co-authors=0");

        org.mockito.ArgumentCaptor<com.eqms.entity.AuditLog> saved = org.mockito.ArgumentCaptor.forClass(com.eqms.entity.AuditLog.class);
        org.mockito.Mockito.verify(auditLogRepository).save(saved.capture());
        assertThat(saved.getValue().getUserReason()).isNull();
        assertThat(saved.getValue().getComment()).startsWith("Document draft updated");
    }

    @Test
    void obsoletingAnAssessmentIsShownAsTheVerbAlone() {
        String shown = org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "mapAction", "TRAINING_ASSESSMENT_OBSOLETED");
        assertThat(shown).isEqualTo("Obsoleted");
        assertThat(com.eqms.util.AuditActionVerb.of("TRAINING_ASSESSMENT_OBSOLETED")).isEqualTo("Obsolete");
    }

    @Test
    void aDateOrANumberThatWasWrittenAsAStatusIsStoredAsAChangeUnderItsOwnName() {
        service.logAs(user, "TRAINING_ACTIVITY", "TRN/QA/26-1", entityId, "TRAINING_SESSION_POSTPONED", "2026-11-30", "2026-12-03", "Room taken");

        org.mockito.ArgumentCaptor<com.eqms.entity.AuditLog> saved = org.mockito.ArgumentCaptor.forClass(com.eqms.entity.AuditLog.class);
        org.mockito.Mockito.verify(auditLogRepository).save(saved.capture());
        assertThat(saved.getValue().getFromStatus()).isNull();
        assertThat(saved.getValue().getToStatus()).isNull();
        assertThat(saved.getValue().getChanges()).hasSize(1);
        assertThat(saved.getValue().getChanges().get(0).getFieldName()).isEqualTo("Session Date");
        assertThat(saved.getValue().getChanges().get(0).getOldValue()).isEqualTo("2026-11-30");
        assertThat(saved.getValue().getChanges().get(0).getNewValue()).isEqualTo("2026-12-03");
    }

    @Test
    void aRealStatusChangeIsStillStoredAsAStatus() {
        service.logAs(user, "TRAINING_ASSESSMENT", "TAS-0001", entityId, "TRAINING_ASSESSMENT_APPROVED", "PENDING_APPROVAL", "EFFECTIVE", "Approved");

        org.mockito.ArgumentCaptor<com.eqms.entity.AuditLog> saved = org.mockito.ArgumentCaptor.forClass(com.eqms.entity.AuditLog.class);
        org.mockito.Mockito.verify(auditLogRepository).save(saved.capture());
        assertThat(saved.getValue().getFromStatus()).isEqualTo("PENDING_APPROVAL");
        assertThat(saved.getValue().getToStatus()).isEqualTo("EFFECTIVE");
        assertThat(saved.getValue().getChanges().get(0).getFieldName()).isEqualTo("Status");
    }

    @Test
    void aFieldNameWrittenInWordsIsShownAsWrittenAndAMachineNameIsTurnedIntoWords() throws Exception {
        java.lang.reflect.Method humanize = AuditTrailService.class.getDeclaredMethod("humanizeField", String.class);
        humanize.setAccessible(true);
        assertThat(humanize.invoke(service, "Row added: SOP.0098 | Quy trình sơ cứu")).isEqualTo("Row added: SOP.0098 | Quy trình sơ cứu");
        assertThat(humanize.invoke(service, "Confirmed Content SHA-256")).isEqualTo("Confirmed Content SHA-256");
        assertThat(humanize.invoke(service, "SHA-256")).isEqualTo("SHA-256");
        assertThat(humanize.invoke(service, "fileSizeBytes")).isEqualTo("File Size Bytes");
        assertThat(humanize.invoke(service, "TRAINING_ACTIVITY")).isEqualTo("Training Activity");
        assertThat(humanize.invoke(service, "REVISION")).isEqualTo("Revision");
        assertThat(humanize.invoke(service, "status")).isEqualTo("Status");
    }

    @Test
    void aNameInCapitalsIsShownAsTheUserWroteIt() throws Exception {
        java.lang.reflect.Method plain = AuditTrailService.class.getDeclaredMethod("plainName", String.class);
        plain.setAccessible(true);
        assertThat(plain.invoke(null, "QUY TRÌNH VỆ SINH")).isEqualTo("QUY TRÌNH VỆ SINH");
        assertThat(plain.invoke(null, "QUALITY")).isEqualTo("QUALITY");
        assertThat(plain.invoke(null, "TRAINING_ASSESSMENT")).isEqualTo("Training Assessment");
    }
}
