package com.eqms.service;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.WorkflowActionPolicy;
import com.eqms.entity.UserAccount;
import com.eqms.repository.DocumentRecordRepository;
import com.eqms.repository.WorkflowActionPolicyRelationRepository;
import com.eqms.service.authorization.ResolvedPolicy;
import com.eqms.service.authorization.ResourceAuthorizationAdapter;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Second real {@link ResourceAuthorizationAdapter} (SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md
 * Phase 1-2). Document Master's real enforcement, verified against the running code, was split
 * across different mechanisms -- unlike Revision's uniform {@code workflow_action_policies}:
 * <ul>
 *   <li>{@code CANCEL}/{@code OBSOLETE}/{@code REOPEN} -- ordinary {@code workflow_action_policies} rows of the
 *       DOCUMENT workflow (V955 moved them out of {@code lifecycle_state_policies}, so one rule lives in one place).</li>
 *   <li>{@code UPDATE_METADATA} -- no policy table at all; {@code DocumentService} checks
 *       {@code documents.document.edit_metadata} directly. Mirrored here as a synthesized policy
 *       (permission-only, no relation requirement) so the shadow evaluator can compare against it
 *       faithfully -- this is NOT a new authorization rule, it is the existing one made visible to
 *       the engine.</li>
 * </ul>
 */
@Component
public class DocumentResourceAdapter implements ResourceAuthorizationAdapter {

    private static final String MODULE_KEY = "DOCUMENT_CONTROL";
    private static final String WORKFLOW_KEY = "DOCUMENT";
    private static final String OBJECT_TYPE = "DOCUMENT";
    private static final String UPDATE_METADATA_PERMISSION = "documents.document.configure_next_metadata";

    private final DocumentRecordRepository documentRepository;
    private final WorkflowActionPolicyService workflowActionPolicyService;
    private final WorkflowActionPolicyRelationRepository workflowActionPolicyRelationRepository;

    public DocumentResourceAdapter(
            DocumentRecordRepository documentRepository,
            WorkflowActionPolicyService workflowActionPolicyService,
            WorkflowActionPolicyRelationRepository workflowActionPolicyRelationRepository
    ) {
        this.documentRepository = documentRepository;
        this.workflowActionPolicyService = workflowActionPolicyService;
        this.workflowActionPolicyRelationRepository = workflowActionPolicyRelationRepository;
    }

    @Override
    public String resourceType() { return "DOCUMENT"; }

    @Override
    public String resolveState(UUID resourceId) {
        DocumentRecord document = findDocument(resourceId);
        return document == null || document.getStatus() == null ? null : document.getStatus().getCode();
    }

    @Override
    public UUID resolveDocumentTypeId(UUID resourceId) {
        DocumentRecord document = findDocument(resourceId);
        return document == null || document.getDocumentType() == null ? null : document.getDocumentType().getId();
    }

    @Override
    public Optional<ResolvedPolicy> resolvePolicy(String actionCode, String state, UUID documentTypeId) {
        if ("UPDATE_METADATA".equals(actionCode)) {
            return Optional.of(new ResolvedPolicy(UPDATE_METADATA_PERMISSION, null, List.of(), "ANY"));
        }
        if (!"CANCEL".equals(actionCode) && !"OBSOLETE".equals(actionCode) && !"REOPEN".equals(actionCode)) {
            // Any other action is not a Document Master lifecycle action: "not configured" is the correct answer.
            return Optional.empty();
        }
        // Cancel, Obsolete and Reopen are ordinary workflow action policies (V955 moved them out of lifecycle_state_policies).
        return workflowActionPolicyService
                .resolvePolicy(MODULE_KEY, WORKFLOW_KEY, OBJECT_TYPE, actionCode, state, documentTypeId)
                .map(policy -> new ResolvedPolicy(
                        policy.getRequiredPermissionCode(),
                        policy.getVersion(),
                        relationCodes(policy, false),
                        policy.getRelationMatchRule(),
                        relationCodes(policy, true)));
    }

    private List<String> relationCodes(WorkflowActionPolicy policy, boolean forbidden) {
        return workflowActionPolicyRelationRepository
                .findAllByPolicy_IdAndActiveTrueOrderByPriorityAsc(policy.getId())
                .stream()
                .filter(r -> r.isForbidden() == forbidden)
                .map(r -> r.getRelationDefinition().getCode())
                .toList();
    }

    @Override
    public Set<String> resolveMatchedRelations(UserAccount actor, UUID resourceId) {
        DocumentRecord document = findDocument(resourceId);
        if (document == null || actor == null || actor.getId() == null) {
            return Set.of();
        }
        Set<String> relations = new HashSet<>();
        if (document.getOwner() != null && Objects.equals(document.getOwner().getId(), actor.getId())) {
            relations.add("OWNER");
        }
        return relations;
    }

    @Override
    public boolean isWithinObjectScope(UserAccount actor, UUID resourceId, String action) {
        // Who may act is decided by permission, relation to the record, state and separation of duties; the department and the Access Profile
        // scope no longer take part (VISIBILITY-TIERS-2026-11-20). The step only confirms that the Document exists.
        return findDocument(resourceId) != null;
    }

    private DocumentRecord findDocument(UUID resourceId) {
        return resourceId == null ? null : documentRepository.findById(resourceId).orElse(null);
    }
}
