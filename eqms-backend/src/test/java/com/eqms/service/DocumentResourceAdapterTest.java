package com.eqms.service;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentStatusDefinition;
import com.eqms.entity.DocumentType;
import com.eqms.entity.AuthorizationRelationDefinition;
import com.eqms.entity.WorkflowActionPolicy;
import com.eqms.entity.WorkflowActionPolicyRelation;
import com.eqms.entity.UserAccount;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.WorkflowActionPolicyRelationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DocumentResourceAdapterTest {

    @Mock private DocumentRecordRepository documentRepository;
    @Mock private WorkflowActionPolicyService workflowActionPolicyService;
    @Mock private WorkflowActionPolicyRelationRepository relationRepository;

    private DocumentResourceAdapter adapter;
    private UserAccount actor;
    private UUID documentId;
    private DocumentRecord document;

    @BeforeEach
    void setUp() {
        adapter = new DocumentResourceAdapter(documentRepository, workflowActionPolicyService, relationRepository);
        actor = new UserAccount();
        actor.setId(UUID.randomUUID());
        documentId = UUID.randomUUID();

        document = new DocumentRecord();
        document.setId(documentId);
        DocumentStatusDefinition status = new DocumentStatusDefinition();
        status.setCode("DRAFT");
        document.setStatus(status);
        DocumentType type = new DocumentType();
        type.setId(UUID.randomUUID());
        document.setDocumentType(type);

        lenient().when(documentRepository.findById(documentId)).thenReturn(Optional.of(document));
    }

    @Test
    void resolveState_readsFromDocumentStatus() {
        assertThat(adapter.resolveState(documentId)).isEqualTo("DRAFT");
    }

    @Test
    void resolveDocumentTypeId_readsFromDocument() {
        assertThat(adapter.resolveDocumentTypeId(documentId)).isEqualTo(document.getDocumentType().getId());
    }

    @Test
    void resolvePolicy_updateMetadata_synthesizesDirectPermissionCheck() {
        // Mirrors the real code path: DocumentService checks documents.document.configure_next_metadata
        // directly, there is no workflow_action_policies/lifecycle_state_policies row consulted.
        var resolved = adapter.resolvePolicy("UPDATE_METADATA", "DRAFT", null);

        assertThat(resolved).isPresent();
        assertThat(resolved.get().requiredPermissionCode()).isEqualTo("documents.document.configure_next_metadata");
        assertThat(resolved.get().requiredRelationCodes()).isEmpty();
    }

    @Test
    void resolvePolicy_reopen_readsFromWorkflowActionPolicies() {
        WorkflowActionPolicy policy = policy("documents.document.reopen");
        when(workflowActionPolicyService.resolvePolicy("DOCUMENT_CONTROL", "DOCUMENT", "DOCUMENT", "REOPEN", "CLOSED_CANCELLED", null))
                .thenReturn(Optional.of(policy));
        when(relationRepository.findAllByPolicy_IdAndActiveTrueOrderByPriorityAsc(any())).thenReturn(List.of());

        assertThat(adapter.resolvePolicy("REOPEN", "CLOSED_CANCELLED", null).get().requiredPermissionCode())
                .isEqualTo("documents.document.reopen");
    }

    @Test
    void resolvePolicy_anotherAction_notConfigured() {
        assertThat(adapter.resolvePolicy("PUBLISH", "DRAFT", null)).isEmpty();
    }

    private WorkflowActionPolicy policy(String permission) {
        WorkflowActionPolicy p = new WorkflowActionPolicy();
        p.setRequiredPermissionCode(permission);
        p.setRelationMatchRule("ANY");
        return p;
    }

    private WorkflowActionPolicyRelation relation(String code, boolean forbidden) {
        AuthorizationRelationDefinition definition = new AuthorizationRelationDefinition();
        definition.setCode(code);
        WorkflowActionPolicyRelation r = new WorkflowActionPolicyRelation();
        r.setRelationDefinition(definition);
        r.setForbidden(forbidden);
        return r;
    }

    @Test
    void resolvePolicy_cancel_readsFromWorkflowActionPolicies() {
        WorkflowActionPolicy policy = policy("documents.document.cancel");
        when(workflowActionPolicyService.resolvePolicy("DOCUMENT_CONTROL", "DOCUMENT", "DOCUMENT", "CANCEL", "DRAFT", null))
                .thenReturn(Optional.of(policy));
        when(relationRepository.findAllByPolicy_IdAndActiveTrueOrderByPriorityAsc(any())).thenReturn(List.of());

        var resolved = adapter.resolvePolicy("CANCEL", "DRAFT", null);

        assertThat(resolved).isPresent();
        assertThat(resolved.get().requiredPermissionCode()).isEqualTo("documents.document.cancel");
        assertThat(resolved.get().requiredRelationCodes()).isEmpty();
    }

    @Test
    void resolvePolicy_returnsRequiredAndForbiddenRelationsOfThePolicy() {
        WorkflowActionPolicy policy = policy("documents.document.cancel");
        when(workflowActionPolicyService.resolvePolicy("DOCUMENT_CONTROL", "DOCUMENT", "DOCUMENT", "CANCEL", "DRAFT", null))
                .thenReturn(Optional.of(policy));
        when(relationRepository.findAllByPolicy_IdAndActiveTrueOrderByPriorityAsc(any()))
                .thenReturn(List.of(relation("OWNER", false), relation("CREATOR", true)));

        var resolved = adapter.resolvePolicy("CANCEL", "DRAFT", null);

        assertThat(resolved.get().requiredRelationCodes()).containsExactly("OWNER");
        assertThat(resolved.get().forbiddenRelationCodes()).containsExactly("CREATOR");
    }

    @Test
    void resolvePolicy_noWorkflowPolicyForTheStatus_notConfigured() {
        when(workflowActionPolicyService.resolvePolicy("DOCUMENT_CONTROL", "DOCUMENT", "DOCUMENT", "CANCEL", "DRAFT", null))
                .thenReturn(Optional.empty());

        assertThat(adapter.resolvePolicy("CANCEL", "DRAFT", null)).isEmpty();
    }

    @Test
    void resolveMatchedRelations_ownerMatches() {
        document.setOwner(actor);

        Set<String> relations = adapter.resolveMatchedRelations(actor, documentId);

        assertThat(relations).containsExactly("OWNER");
    }

    @Test
    void resolveMatchedRelations_notOwner_empty() {
        UserAccount otherOwner = new UserAccount();
        otherOwner.setId(UUID.randomUUID());
        document.setOwner(otherOwner);

        assertThat(adapter.resolveMatchedRelations(actor, documentId)).isEmpty();
    }

    @Test
    void isWithinObjectScope_existingDocument_isWithinScope() {

        assertThat(adapter.isWithinObjectScope(actor, documentId, "VIEW")).isTrue();
    }

    @Test
    void isWithinObjectScope_unknownDocument_deniedFailClosed() {
        when(documentRepository.findById(documentId)).thenReturn(Optional.empty());

        assertThat(adapter.isWithinObjectScope(actor, documentId, "VIEW")).isFalse();
    }
}
