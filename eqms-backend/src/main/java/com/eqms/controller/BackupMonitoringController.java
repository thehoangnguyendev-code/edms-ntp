package com.eqms.controller;

import com.eqms.auth.CurrentUserService;
import com.eqms.entity.UserAccount;
import com.eqms.exception.ApiErrorResponse;
import com.eqms.service.PermissionEvaluationService;
import com.eqms.service.backup.BackupMonitoringSettingsService;
import com.eqms.service.backup.BackupMonitoringStatusService;
import com.eqms.service.backup.BackupReportService;
import com.eqms.service.backup.RestoreRecordService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Backup monitoring (DEC-BACKUP-2026-12-04-01): the Backup Overview, the Backup History of the reports the jobs sent, the Restore Records and the
 * settings. Viewing needs backup.module.view; recording a restore backup.rehearsal.record; deciding on it backup.rehearsal.approve (never the
 * person who recorded it) with an electronic signature; the settings backup.admin.manage. Nothing here starts a backup or a restore.
 */
@RestController
@RequestMapping("/backup-monitoring")
public class BackupMonitoringController {

    static final String VIEW = "backup.module.view";

    private final CurrentUserService currentUserService;
    private final PermissionEvaluationService permissions;
    private final BackupMonitoringStatusService status;
    private final BackupReportService reports;
    private final RestoreRecordService records;
    private final BackupMonitoringSettingsService settings;

    public BackupMonitoringController(CurrentUserService currentUserService, PermissionEvaluationService permissions, BackupMonitoringStatusService status,
                                      BackupReportService reports, RestoreRecordService records, BackupMonitoringSettingsService settings) {
        this.currentUserService = currentUserService;
        this.permissions = permissions;
        this.status = status;
        this.reports = reports;
        this.records = records;
        this.settings = settings;
    }

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> overview() {
        require(VIEW);
        return ok(status.overview());
    }

    @GetMapping("/reports")
    public ResponseEntity<Map<String, Object>> reports(@RequestParam(required = false) String search, @RequestParam(required = false) String kind,
                                                       @RequestParam(required = false) String status, @RequestParam(required = false) String startedFrom,
                                                       @RequestParam(required = false) String startedTo, @RequestParam(defaultValue = "startedAt") String sortBy,
                                                       @RequestParam(defaultValue = "desc") String sortDirection, @RequestParam(defaultValue = "1") int page,
                                                       @RequestParam(defaultValue = "10") int limit) {
        require(VIEW);
        return ok(reports.page(cut(search, 200), kind, status, startedFrom, startedTo, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/reports/{reportNumber}")
    public ResponseEntity<Map<String, Object>> report(@PathVariable String reportNumber) {
        require(VIEW);
        return ok(reports.detail(reportNumber));
    }

    @GetMapping("/restore-records")
    public ResponseEntity<Map<String, Object>> records(@RequestParam(required = false) String search, @RequestParam(required = false) String mode,
                                                       @RequestParam(required = false) String result, @RequestParam(required = false) String status,
                                                       @RequestParam(required = false) String performedFrom, @RequestParam(required = false) String performedTo,
                                                       @RequestParam(defaultValue = "performedAt") String sortBy, @RequestParam(defaultValue = "desc") String sortDirection,
                                                       @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int limit) {
        require(VIEW);
        return ok(records.page(cut(search, 200), mode, result, status, performedFrom, performedTo, sortBy, sortDirection, page, limit));
    }

    @GetMapping("/restore-records/candidates")
    public ResponseEntity<Map<String, Object>> candidates() {
        require(BackupMonitoringStatusService.RECORD);
        return ok(Map.of("data", records.candidates()));
    }

    @GetMapping("/restore-records/{recordNumber}")
    public ResponseEntity<Map<String, Object>> record(@PathVariable String recordNumber) {
        UserAccount actor = require(VIEW);
        Map<String, Object> out = new LinkedHashMap<>(records.detail(recordNumber));
        // what this person may do with the record (a hint for the screen; the server checks again)
        boolean pending = "PENDING_APPROVAL".equals(out.get("status"));
        boolean own = actor.getUsername() != null && actor.getUsername().equalsIgnoreCase(String.valueOf(out.get("recordedByUsername")));
        out.put("canDecide", pending && !own && permissions.hasPermission(actor, BackupMonitoringStatusService.APPROVE));
        out.put("ownRecord", own);
        out.remove("recordedByUsername");
        out.remove("decidedByUsername");
        return ok(out);
    }

    @PostMapping("/restore-records")
    public ResponseEntity<Map<String, Object>> create(@RequestBody RestoreRecordService.CreateBody body) {
        UserAccount actor = require(BackupMonitoringStatusService.RECORD);
        Map<String, Object> out = new LinkedHashMap<>(records.create(actor, body));
        out.remove("recordedByUsername");
        out.remove("decidedByUsername");
        return ok(out);
    }

    @PostMapping("/restore-records/{recordNumber}/decision")
    public ResponseEntity<Map<String, Object>> decide(@PathVariable String recordNumber, @RequestBody RestoreRecordService.DecisionBody body) {
        UserAccount actor = require(BackupMonitoringStatusService.APPROVE);
        Map<String, Object> out = new LinkedHashMap<>(records.decide(actor, recordNumber, body));
        out.remove("recordedByUsername");
        out.remove("decidedByUsername");
        return ok(out);
    }

    @GetMapping("/settings")
    public ResponseEntity<Map<String, Object>> settings() {
        require(BackupMonitoringStatusService.MANAGE);
        return ok(settings.view());
    }

    @PutMapping("/settings")
    public ResponseEntity<Map<String, Object>> updateSettings(@RequestBody BackupMonitoringSettingsService.SettingsWrite body) {
        return ok(settings.update(require(BackupMonitoringStatusService.MANAGE), body));
    }

    @PostMapping("/settings/report-key")
    public ResponseEntity<Map<String, Object>> newKey(@RequestBody BackupMonitoringSettingsService.KeyWrite body) {
        return ok(settings.newKey(require(BackupMonitoringStatusService.MANAGE), body));
    }

    @PostMapping("/settings/report-key/revoke")
    public ResponseEntity<Map<String, Object>> revokeKey(@RequestBody BackupMonitoringSettingsService.KeyWrite body) {
        return ok(settings.revokeKey(require(BackupMonitoringStatusService.MANAGE), body));
    }

    /**
     * The refusals of this module carry a machine code (BACKUP_SETTINGS_CHANGED, RESTORE_RECORD_ALREADY_DECIDED...) as the reason of a
     * ResponseStatusException. The shared handler would answer them as RESOURCE_NOT_FOUND with the status text around the code, so here the code
     * itself is the error code the screen maps to its sentence. Only this controller is affected.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiErrorResponse> refused(ResponseStatusException refusal) {
        String code = refusal.getReason() == null ? refusal.getStatusCode().toString() : refusal.getReason();
        return ResponseEntity.status(refusal.getStatusCode()).cacheControl(CacheControl.noStore())
                .body(new ApiErrorResponse(new ApiErrorResponse.ErrorBody(code, code, List.of())));
    }

    private UserAccount require(String permission) {
        UserAccount actor = currentUserService.requireCurrentUser();
        if (!permissions.hasPermission(actor, permission)) throw new AccessDeniedException("Permission " + permission + " required");
        return actor;
    }

    private static String cut(String value, int max) {
        return value == null ? null : value.length() > max ? value.substring(0, max) : value;
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
