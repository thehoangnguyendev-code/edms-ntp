package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.UserAccount;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.ai.AiAssistantService;
import com.eqms.service.ai.AiProviderPreset;
import com.eqms.service.ai.AiProviderService;
import com.eqms.util.ConfigurationAuditPage;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/** Configuration > Integrations > API Key. Reading needs the View permission of Integrations, every change and every call to a service the Manage permission. */
@RestController
@RequestMapping("/settings/ai-providers")
public class AiProviderController {
    public record Preset(String code, String label, String defaultBaseUrl, boolean addressEditable, boolean keyRequired) {}

    public record Overview(List<AiProviderService.View> providers, List<Preset> presets, AiAssistantService.Settings assistant) {}

    private final AiProviderService providers;
    private final AiAssistantService assistant;
    private final com.eqms.service.assistant.AssistantHistoryService history;
    private final CurrentUserService currentUserService;
    private final PermissionEvaluationService permissions;

    public AiProviderController(AiProviderService providers, AiAssistantService assistant, CurrentUserService currentUserService, PermissionEvaluationService permissions,
                                com.eqms.service.assistant.AssistantHistoryService history) {
        this.history = history;
        this.providers = providers;
        this.assistant = assistant;
        this.currentUserService = currentUserService;
        this.permissions = permissions;
    }

    @GetMapping
    public Overview overview() {
        require(ConfigurationAuditPage.INTEGRATIONS.viewPermission());
        return new Overview(providers.list(), Arrays.stream(AiProviderPreset.values())
                .map(p -> new Preset(p.name(), p.label(), p.defaultBaseUrl(), p.addressEditable(), p.keyRequired())).toList(), assistant.settings());
    }

    /** The tokens counted by this system. */
    @GetMapping("/usage")
    public AiAssistantService.Usage usage() {
        require(ConfigurationAuditPage.INTEGRATIONS.viewPermission());
        return assistant.usage();
    }

    /** Asks the AI service with the saved key, so it needs the Manage permission like every call to a service. */
    @GetMapping("/balance")
    public com.eqms.service.ai.AiBalance balance(@org.springframework.web.bind.annotation.RequestParam(defaultValue = "false") boolean fresh) {
        manager();
        return providers.balance(fresh);
    }

    @PostMapping
    public AiProviderService.View create(@RequestBody AiProviderService.Input input) {
        return providers.create(manager(), input);
    }

    @PutMapping("/{id}")
    public AiProviderService.View update(@PathVariable UUID id, @RequestBody AiProviderService.Input input) {
        return providers.update(manager(), id, input);
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable UUID id) {
        providers.delete(manager(), id);
    }

    @PostMapping("/{id}/default")
    public AiProviderService.View useForAssistant(@PathVariable UUID id) {
        return providers.useForAssistant(manager(), id);
    }

    @PostMapping("/{id}/test")
    public AiProviderService.View test(@PathVariable UUID id) {
        return providers.test(manager(), id);
    }

    @GetMapping("/{id}/models")
    public List<String> models(@PathVariable UUID id) {
        manager();
        return providers.models(id);
    }

    /** The answers people rated, with their question: who rates one shows it to the administrator. */
    @GetMapping("/ratings")
    public com.eqms.dto.user.PageResponse<com.eqms.service.assistant.AssistantHistoryService.Rated> ratings(
            @org.springframework.web.bind.annotation.RequestParam(required = false) String rating,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "1") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "10") int limit) {
        manager();
        return history.rated(rating, page, limit);
    }

    @PutMapping("/assistant")
    public AiAssistantService.Settings saveAssistant(@RequestBody AiAssistantService.Settings settings) {
        return assistant.save(manager(), settings);
    }

    private UserAccount manager() {
        return require(ConfigurationAuditPage.INTEGRATIONS.managePermission());
    }

    private UserAccount require(String permission) {
        UserAccount user = currentUserService.requireCurrentUser();
        if (!permissions.hasPermission(user, permission)) throw new AccessDeniedException("Permission required: " + permission);
        return user;
    }
}
