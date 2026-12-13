package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.user.PaginationResponse;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.integrity.IntegritySealService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;


/**
 * Read-only view of the audit trail integrity seals (post-quantum signed, see IntegritySealService). Who may see it is a
 * proposal, not a decision: the same people who may view the Audit Trail. It never starts a check or changes anything.
 */
@RestController
@RequestMapping("/audit-trail/integrity")
public class IntegritySealController {

    /** Overview figures plus one page of seals. */
    public record IntegrityResponse(IntegritySealService.Overview overview, PaginationResponse pagination) {
    }

    private final IntegritySealService service;
    private final CurrentUserService currentUser;
    private final PermissionEvaluationService permissions;

    public IntegritySealController(IntegritySealService service, CurrentUserService currentUser, PermissionEvaluationService permissions) {
        this.service = service;
        this.currentUser = currentUser;
        this.permissions = permissions;
    }

    @GetMapping
    public ResponseEntity<IntegrityResponse> overview(@RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        var actor = currentUser.requireCurrentUser();
        if (!permissions.hasAnyPermission(actor, "audit.view", "audittrail.module.view", "VIEW_AUDIT_TRAIL")) {
            throw new AccessDeniedException("Audit trail view permission required");
        }
        var overview = service.overview(page, limit);
        int size = Math.max(1, Math.min(limit, 100));
        int totalPages = (int) Math.max(1, (overview.totalSeals() + size - 1) / size);
        return ResponseEntity.ok(new IntegrityResponse(overview, new PaginationResponse(Math.max(1, page), size, overview.totalSeals(), totalPages)));
    }
}
