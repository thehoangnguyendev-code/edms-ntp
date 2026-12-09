package com.eqms;

import com.eqms.entity.Department;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.repository.DocumentRelationRepository;
import com.eqms.repository.DocumentRevisionRepository;
import com.eqms.repository.DocumentStakeholderHistoryRepository;
import com.eqms.repository.DocumentWorkflowParticipantRepository;
import com.eqms.repository.RevisionWorkflowParticipantRepository;
import com.eqms.service.DocumentAuthorizationService;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.SystemConfigurationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;

/**
 * Document Control has two levels of visibility (THIET_KE_HAI_MUC_NHIN_THAY_2026_12_09): named in the flow, or view everything. Belonging to the
 * same Department opens nothing by itself (the department level was removed with documents.document.view_department).
 */
@ExtendWith(MockitoExtension.class)
class DocumentTwoLevelsVisibilityTest {

    @Mock private DocumentWorkflowParticipantRepository documentWorkflowParticipantRepository;
    @Mock private RevisionWorkflowParticipantRepository revisionWorkflowParticipantRepository;
    @Mock private DocumentRevisionRepository documentRevisionRepository;
    @Mock private PermissionEvaluationService permissionEvaluationService;
    @Mock private DocumentRelationRepository documentRelationRepository;
    @Mock private DocumentStakeholderHistoryRepository documentStakeholderHistoryRepository;
    @Mock private SystemConfigurationService systemConfigurationService;

    @InjectMocks
    private DocumentAuthorizationService service;

    private final UUID ownDepartmentId = UUID.randomUUID();
    private final UUID otherDepartmentId = UUID.randomUUID();
    private UserAccount viewer;
    private DocumentRecord document;
    private DocumentRevisionRecord revision;

    @BeforeEach
    void setUp() {
        viewer = new UserAccount();
        viewer.setId(UUID.randomUUID());
        viewer.setDepartmentId(ownDepartmentId);

        document = new DocumentRecord();
        document.setId(UUID.randomUUID());
        document.setDepartment(department(ownDepartmentId));

        revision = new DocumentRevisionRecord();
        revision.setId(UUID.randomUUID());
        revision.setDocument(document);

        lenient().when(documentWorkflowParticipantRepository.findAllByDocument_IdOrderBySequenceOrderAsc(any())).thenReturn(List.of());
        lenient().when(revisionWorkflowParticipantRepository.countByRevision_Document_IdAndUser_Id(any(), any())).thenReturn(0L);
        lenient().when(revisionWorkflowParticipantRepository.findAllByRevision_IdAndParticipantTypeOrderBySequenceOrderAsc(any(), any())).thenReturn(List.of());
        lenient().when(systemConfigurationService.getRetainVisibilityForRemovedParticipantTypes()).thenReturn(Set.of());
    }

    private static Department department(UUID id) {
        Department department = new Department();
        department.setId(id);
        return department;
    }

    private void grant(String... codes) {
        for (String code : codes) {
            lenient().when(permissionEvaluationService.hasPermission(viewer, code)).thenReturn(true);
        }
    }

    @Test
    void sameDepartment_withoutAName_seesNothing_evenWithTheBaseViewPermission() {
        grant("documents.document.view");
        assertThat(service.canViewDocument(viewer, document)).isFalse();
        assertThat(service.canViewRevision(viewer, revision)).isFalse();
        assertThatThrownBy(() -> service.requireCanViewDocument(viewer, document)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.requireCanViewRevision(viewer, revision)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void nullUser_isRefused() {
        assertThat(service.canViewDocument(null, document)).isFalse();
    }

    @Test
    void personNamedInTheFlowOfAnotherDepartment_stillSeesTheirOwnRecord() {
        grant("documents.document.view");
        document.setDepartment(department(otherDepartmentId));
        document.setAuthor(viewer);
        assertThat(service.canViewDocument(viewer, document)).isTrue();
    }

    @Test
    void viewEverything_seesEveryDepartment() {
        grant("documents.document.view_all");
        document.setDepartment(department(otherDepartmentId));
        assertThat(service.canViewAllDocuments(viewer)).isTrue();
        assertThat(service.canViewDocument(viewer, document)).isTrue();
        assertThat(service.canViewRevision(viewer, revision)).isTrue();
    }

    @Test
    void personNamedInTheFlow_isAnActor_butTheSameDepartmentAloneIsNot() {
        grant("documents.document.view");
        assertThat(service.canViewDocumentAsActor(viewer, document)).isFalse();
        document.setAuthor(viewer);
        assertThat(service.canViewDocumentAsActor(viewer, document)).isTrue();
    }
}
