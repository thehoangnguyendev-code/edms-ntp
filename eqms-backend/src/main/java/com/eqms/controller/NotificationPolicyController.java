package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.notification.NotificationPolicyDetailResponse;
import com.eqms.dto.notification.NotificationPolicySummaryResponse;
import com.eqms.dto.notification.NotificationPreviewRequest;
import com.eqms.dto.notification.NotificationPreviewResponse;
import com.eqms.dto.notification.NotificationTemplateVersionResponse;
import com.eqms.dto.notification.UpdateNotificationPolicyRequest;
import com.eqms.dto.notification.UpdateNotificationTemplateRequest;
import com.eqms.dto.user.PageResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuthorizationService;
import com.eqms.service.NotificationPolicyService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/notification-policies")
public class NotificationPolicyController {

    private static final String VIEW_PERMISSION = "settings.notification_policy.view";
    private static final String MANAGE_PERMISSION = "settings.notification_policy.manage";

    private final NotificationPolicyService notificationPolicyService;
    private final com.eqms.service.NotificationTranslationService translationService;
    private final AuthorizationService authorizationService;
    private final CurrentUserService currentUserService;

    public NotificationPolicyController(
            NotificationPolicyService notificationPolicyService,
            AuthorizationService authorizationService,
            CurrentUserService currentUserService,
            com.eqms.service.NotificationTranslationService translationService
    ) {
        this.translationService = translationService;
        this.notificationPolicyService = notificationPolicyService;
        this.authorizationService = authorizationService;
        this.currentUserService = currentUserService;
    }

    @GetMapping
    public ResponseEntity<PageResponse<NotificationPolicySummaryResponse>> list(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String module,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String channel,
            @RequestParam(defaultValue = "module") String sortBy,
            @RequestParam(defaultValue = "asc") String sortDirection,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int limit
    ) {
        requireView();
        return ResponseEntity.ok(notificationPolicyService.list(search, module, status, channel, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/{eventCode}")
    public ResponseEntity<NotificationPolicyDetailResponse> getDetail(@PathVariable String eventCode) {
        requireView();
        return ResponseEntity.ok(notificationPolicyService.getDetail(eventCode));
    }

    @PutMapping("/{eventCode}")
    public ResponseEntity<NotificationPolicyDetailResponse> updatePolicy(
            @PathVariable String eventCode,
            @RequestBody UpdateNotificationPolicyRequest request
    ) {
        requireManage();
        return ResponseEntity.ok(notificationPolicyService.updatePolicy(eventCode, request));
    }

    /** The icon of the in-app notification; optional, empty meaning the icon of its kind. Its colour follows the priority. */
    public record AppearanceBody(String icon, java.time.Instant expectedUpdatedAt) {
    }

    @PutMapping("/{eventCode}/appearance")
    public ResponseEntity<NotificationPolicyDetailResponse> updateAppearance(
            @PathVariable String eventCode,
            @RequestBody AppearanceBody body
    ) {
        requireManage();
        return ResponseEntity.ok(notificationPolicyService.updateAppearance(eventCode, body.icon(), body.expectedUpdatedAt()));
    }

    @PutMapping("/{eventCode}/templates/{channel}")
    public ResponseEntity<NotificationTemplateVersionResponse> updateTemplate(
            @PathVariable String eventCode,
            @PathVariable String channel,
            @RequestBody UpdateNotificationTemplateRequest request
    ) {
        requireManage();
        return ResponseEntity.ok(notificationPolicyService.updateTemplate(eventCode, channel, request));
    }

    @GetMapping("/{eventCode}/templates/{channel}/history")
    public ResponseEntity<List<NotificationTemplateVersionResponse>> getHistory(
            @PathVariable String eventCode,
            @PathVariable String channel
    ) {
        requireView();
        return ResponseEntity.ok(notificationPolicyService.getHistory(eventCode, channel));
    }

    @PostMapping("/{eventCode}/templates/{channel}/restore/{versionId}")
    public ResponseEntity<NotificationTemplateVersionResponse> restoreVersion(
            @PathVariable String eventCode,
            @PathVariable String channel,
            @PathVariable UUID versionId
    ) {
        requireManage();
        return ResponseEntity.ok(notificationPolicyService.restoreVersion(eventCode, channel, versionId));
    }


    /** The Vietnamese wording of one channel: whether it may be translated, the placeholders it must keep, and the translation in use. */
    @GetMapping("/{eventCode}/translations/{channel}")
    public ResponseEntity<java.util.Map<String, Object>> getTranslation(@PathVariable String eventCode, @PathVariable String channel) {
        requireView();
        return ResponseEntity.ok(translationService.get(eventCode, channel));
    }

    @PutMapping("/{eventCode}/translations/{channel}")
    public ResponseEntity<java.util.Map<String, Object>> saveTranslation(@PathVariable String eventCode, @PathVariable String channel,
                                                                         @RequestBody com.eqms.service.NotificationTranslationService.SaveRequest request) {
        requireManage();
        return ResponseEntity.ok(translationService.save(eventCode, channel, request));
    }

    public record TestSendBody(String to, String language) {
    }

    /** Sends the published email of the event, with example values, to one address. */
    @PostMapping("/{eventCode}/test-send")
    public ResponseEntity<java.util.Map<String, Object>> testSend(@PathVariable String eventCode, @RequestBody TestSendBody body) {
        requireManage();
        notificationPolicyService.testSend(eventCode, body.to(), body.language());
        return ResponseEntity.ok(java.util.Map.of("sent", true));
    }

    @GetMapping("/{eventCode}/variables")
    public ResponseEntity<List<com.eqms.dto.notification.NotificationVariableResponse>> variables(@PathVariable String eventCode) {
        requireView();
        return ResponseEntity.ok(notificationPolicyService.variables(eventCode));
    }

    @PostMapping("/{eventCode}/preview")
    public ResponseEntity<NotificationPreviewResponse> preview(
            @PathVariable String eventCode,
            @RequestBody NotificationPreviewRequest request,
        @org.springframework.web.bind.annotation.RequestParam(required = false) String language
    ) {
        requireView();
        return ResponseEntity.ok(notificationPolicyService.preview(eventCode, request, language));
    }

    private void requireView() {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        authorizationService.require(currentUser, VIEW_PERMISSION);
    }

    private void requireManage() {
        UserAccount currentUser = currentUserService.requireCurrentUser();
        authorizationService.require(currentUser, MANAGE_PERMISSION);
    }
}
