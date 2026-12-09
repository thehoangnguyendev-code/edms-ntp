package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.CreatePromptGenerationRunRequest;
import com.eqms.dto.CreatePromptSpecificationRequest;
import com.eqms.dto.PromptGenerationRunResponse;
import com.eqms.dto.PromptSpecificationResponse;
import com.eqms.dto.PromptSpecificationSummaryResponse;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.PromptSpecificationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/prompt-specs")
public class PromptSpecificationController {

    /** Same permission as the Features configuration screen: these routes are a system-level specification tool. */
    private static final String REQUIRED_PERMISSION = "settings.config_features.manage";

    private final PromptSpecificationService promptSpecificationService;
    private final CurrentUserService currentUserService;
    private final PermissionEvaluationService permissionEvaluationService;

    public PromptSpecificationController(
            PromptSpecificationService promptSpecificationService,
            CurrentUserService currentUserService,
            PermissionEvaluationService permissionEvaluationService
    ) {
        this.promptSpecificationService = promptSpecificationService;
        this.currentUserService = currentUserService;
        this.permissionEvaluationService = permissionEvaluationService;
    }

    private void requireAccess() {
        if (!permissionEvaluationService.hasPermission(currentUserService.requireCurrentUser(), REQUIRED_PERMISSION)) {
            throw new AccessDeniedException("Prompt specification permission required");
        }
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PromptSpecificationResponse create(@Valid @RequestBody CreatePromptSpecificationRequest request) {
        requireAccess();
        return promptSpecificationService.create(request);
    }

    @GetMapping
    public List<PromptSpecificationSummaryResponse> list() {
        requireAccess();
        return promptSpecificationService.list();
    }

    @GetMapping("/{id}")
    public PromptSpecificationResponse getById(@PathVariable UUID id) {
        requireAccess();
        return promptSpecificationService.getById(id);
    }

    @PostMapping("/{id}/runs")
    @ResponseStatus(HttpStatus.CREATED)
    public PromptGenerationRunResponse createRun(
            @PathVariable UUID id,
            @Valid @RequestBody CreatePromptGenerationRunRequest request
    ) {
        requireAccess();
        return promptSpecificationService.createRun(id, request);
    }
}
