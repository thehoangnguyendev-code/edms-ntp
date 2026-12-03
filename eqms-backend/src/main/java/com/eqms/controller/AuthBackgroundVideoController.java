package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.repository.SystemConfigurationRepository;
import com.eqms.service.AuthBackgroundVideoStore;
import com.eqms.service.AuthBackgroundVideoTranscoder;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.SystemConfigurationService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

@RestController
public class AuthBackgroundVideoController {
    private final AuthBackgroundVideoStore store;
    private final AuthBackgroundVideoTranscoder transcoder;
    private final CurrentUserService currentUser;
    private final PermissionEvaluationService permissions;
    private final SystemConfigurationRepository configurations;

    public AuthBackgroundVideoController(AuthBackgroundVideoStore store, AuthBackgroundVideoTranscoder transcoder, CurrentUserService currentUser, PermissionEvaluationService permissions, SystemConfigurationRepository configurations) {
        this.store = store; this.transcoder = transcoder; this.currentUser = currentUser; this.permissions = permissions; this.configurations = configurations;
    }
    private void requireManage() {
        if (!permissions.hasPermission(currentUser.requireCurrentUser(), "settings.config_general.manage")) throw new AccessDeniedException("Configuration permission required");
    }
    @PostMapping(value = "/settings/system/auth-background-video", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@RequestParam("video") MultipartFile video) throws IOException {
        requireManage();
        return Map.of("id", store.save(currentUser.requireCurrentUser().getId(), transcoder.transcode(video)).toString());
    }
    /** A video for a slide of the Split sign-in screen: shorter than 30 seconds, reduced to 1920 pixels and optimized; stored as the background videos are. */
    @PostMapping(value = "/settings/system/login-slide-video", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> uploadSlideVideo(@RequestParam("video") MultipartFile video) throws IOException {
        requireManage();
        return Map.of("id", store.save(currentUser.requireCurrentUser().getId(), transcoder.transcode(video, AuthBackgroundVideoTranscoder.SLIDE)).toString());
    }
    @GetMapping("/settings/system/auth-background-video/{id}")
    public ResponseEntity<byte[]> preview(@PathVariable UUID id) {
        requireManage();
        return store.read(id).map(bytes -> ResponseEntity.ok().contentType(MediaType.parseMediaType("video/mp4")).cacheControl(CacheControl.noStore()).body(bytes)).orElseGet(() -> ResponseEntity.notFound().build());
    }
    @GetMapping("/branding/auth-background-video/{id}")
    public ResponseEntity<Resource> active(@PathVariable UUID id) {
        boolean active = configurations.findByConfigKey("default").map(config -> {
            var general = config.getGeneralConfig();
            var background = general.path("appearance").path("authBackground");
            return ("video".equals(background.path("mode").asText()) && id.toString().equals(background.path("videoId").asText()))
                    || SystemConfigurationService.loginCarouselVideoIds(general).contains(id.toString());
        }).orElse(false);
        // a stored video never changes (a new upload gets a new id), so the browser keeps it for a year and the sign-in screen plays it at once;
        // a Resource body lets Spring answer the Range requests that browsers (Safari above all) send for a video
        return active
                ? store.read(id).map(bytes -> ResponseEntity.ok().contentType(MediaType.parseMediaType("video/mp4"))
                        .cacheControl(CacheControl.maxAge(java.time.Duration.ofDays(365)).cachePublic().immutable())
                        .body((Resource) new ByteArrayResource(bytes))).orElseGet(() -> ResponseEntity.notFound().build())
                : ResponseEntity.notFound().build();
    }
}
