package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.security.AuthorizationEvaluateRequest;
import com.eqms.dto.security.AuthorizationRelationDefinitionResponse;
import com.eqms.entity.AuthorizationRelationDefinition;
import com.eqms.entity.UserAccount;
import com.eqms.repository.AuthorizationRelationDefinitionRepository;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.authorization.AuthorizationDecision;
import com.eqms.service.authorization.AuthorizationEngineService;
import com.eqms.service.authorization.AuthorizationRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * New unified authorization API (SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md §5.2), running
 * alongside the existing {@code /security/*} endpoints -- not a replacement. Scoped to what is
 * actually useful before any {@code ResourceAuthorizationAdapter} exists: the admin simulator
 * (so the engine's permission+scope+relation logic can already be exercised and shadow-tested
 * once module adapters land in Phase 1-2+) and read access to the relation catalog from Phase 0.3.
 * CRUD for access-profiles/permission-sets/scope-rules/object-grants/workflow-policies/sod-rules
 * already exists under {@code /security/*} and is deliberately NOT duplicated here yet -- that
 * consolidation belongs to the Phase 4 Authorization Console cutover, not Phase 0 scaffolding.
 */
@RestController
@RequestMapping("/authorization")
public class AuthorizationController {

    private final AuthorizationEngineService engine;
    private final AuthorizationRelationDefinitionRepository relationDefinitionRepository;
    private final CurrentUserService currentUserService;
    private final PermissionEvaluationService permissionEvaluationService;
    private final UserAccountRepository userAccountRepository;
    private final com.eqms.service.authorization.AuthorizationResourceLookupService resourceLookup;

    public AuthorizationController(
            AuthorizationEngineService engine,
            AuthorizationRelationDefinitionRepository relationDefinitionRepository,
            CurrentUserService currentUserService,
            PermissionEvaluationService permissionEvaluationService,
            UserAccountRepository userAccountRepository,
            com.eqms.service.authorization.AuthorizationResourceLookupService resourceLookup
    ) {
        this.resourceLookup = resourceLookup;
        this.engine = engine;
        this.relationDefinitionRepository = relationDefinitionRepository;
        this.currentUserService = currentUserService;
        this.permissionEvaluationService = permissionEvaluationService;
        this.userAccountRepository = userAccountRepository;
    }

    /** Admin simulator -- evaluates a decision without executing any mutation. */
    @PostMapping("/evaluate")
    public AuthorizationDecision evaluate(@RequestBody AuthorizationEvaluateRequest request) {
        UserAccount caller = currentUserService.requireCurrentUser();
        // Same governance-scope gate as the pre-existing EffectiveAccessDiagnosisService
        // simulator -- this is its successor entry point, not a separate feature with looser
        // access.
        if (!permissionEvaluationService.hasPermission(caller, "security.access_profiles.update")) {
            throw new AccessDeniedException("Access profile management permission required");
        }
        UserAccount subject = userAccountRepository.findById(request.subjectUserId())
                .orElseThrow(() -> new IllegalArgumentException("Subject user not found"));
        java.util.UUID resourceId = request.resourceId();
        if (resourceId == null && "REPORT_TEMPLATE".equals(request.resourceType()) && request.resourceCode() != null && !request.resourceCode().isBlank()) {
            resourceId = com.eqms.service.ReportTemplateResourceAdapter.idOf(request.resourceCode().trim());
        }
        return engine.authorize(new AuthorizationRequest(
                subject, request.resourceType(), resourceId, request.actionCode(), request.context()));
    }

    /** The Simulator finds a record by its number or name instead of a pasted id: same gate as {@link #evaluate}. */
    @GetMapping("/resource-lookup")
    public List<com.eqms.service.authorization.AuthorizationResourceLookupService.Found> resourceLookup(
            @RequestParam String resourceType, @RequestParam(required = false) String search, @RequestParam(defaultValue = "20") int limit) {
        UserAccount caller = currentUserService.requireCurrentUser();
        if (!permissionEvaluationService.hasPermission(caller, "security.access_profiles.update")) {
            throw new AccessDeniedException("Access profile management permission required");
        }
        return resourceLookup.find(resourceType, search, limit);
    }

    /** Read-only relation catalog (SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md §5.3 "Relation Definitions"). */
    @GetMapping("/relation-definitions")
    public List<AuthorizationRelationDefinitionResponse> relationDefinitions(
            @RequestParam(required = false) String resourceType
    ) {
        UserAccount caller = currentUserService.requireCurrentUser();
        // Uses the actually-deployed permission code, not the target catalog's
        // "security.workflow_policies.*" (SECURITY_AUTHORIZATION_HYBRID_REFACTOR_PLAN.md §1.1
        // rule 7: never rename a deployed permission just to match the document).
        if (!permissionEvaluationService.hasAnyPermission(caller,
                "security.workflow_authorization.view", "security.workflow_authorization.manage")) {
            throw new AccessDeniedException("Workflow authorization view permission required");
        }
        var rows = StringUtils.hasText(resourceType)
                ? relationDefinitionRepository.findAllByResourceTypeAndActiveTrueOrderByCodeAsc(resourceType)
                : relationDefinitionRepository.findAllByOrderByResourceTypeAscCodeAsc();
        return rows.stream().map(AuthorizationRelationDefinitionResponse::from).toList();
    }
}
