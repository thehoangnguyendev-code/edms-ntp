package com.eqms.controller;

import com.eqms.service.backup.BackupMonitoringSettingsService;
import com.eqms.service.backup.BackupReportService;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/**
 * Where the server's backup jobs send their reports (DEC-BACKUP-2026-12-04-01). There is no signed-in person: a report is accepted only from an
 * address the Admin allowed AND with the report key (header X-Backup-Report-Token). The address is the one of the connection: forwarded headers
 * are not read, so a sender cannot claim another address. A refused report stays on the NAS (reports/pending) and is sent again by the next job.
 */
@RestController
@RequestMapping("/integrations")
public class BackupReportIntakeController {

    private static final Logger log = LoggerFactory.getLogger(BackupReportIntakeController.class);

    private final BackupMonitoringSettingsService settings;
    private final BackupReportService reports;

    public BackupReportIntakeController(BackupMonitoringSettingsService settings, BackupReportService reports) {
        this.settings = settings;
        this.reports = reports;
    }

    @PostMapping("/backup-reports")
    public ResponseEntity<Map<String, Object>> receive(@RequestHeader(value = "X-Backup-Report-Token", required = false) String key,
                                                       @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
        String sender = request.getRemoteAddr();
        if (!settings.sourceAllowed(sender)) {
            log.warn("Backup report refused: sender {} is not an allowed address", sender);
            return refuse(HttpStatus.FORBIDDEN, "BACKUP_REPORT_SENDER_NOT_ALLOWED");
        }
        if (!settings.keyMatches(key)) {
            log.warn("Backup report refused: wrong or missing report key from {}", sender);
            return refuse(HttpStatus.UNAUTHORIZED, "BACKUP_REPORT_KEY_INVALID");
        }
        BackupReportService.Received received = reports.receive(body, sender);
        return ResponseEntity.status(received.duplicate() ? HttpStatus.OK : HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(Map.of("reportNumber", received.reportNumber(), "duplicate", received.duplicate()));
    }

    /** A report refused for its content answers with the machine code alone, the same shape as the other refusals of this address. */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> refused(ResponseStatusException refusal) {
        return refuse(HttpStatus.valueOf(refusal.getStatusCode().value()), refusal.getReason() == null ? "BACKUP_REPORT_INVALID" : refusal.getReason());
    }

    private static ResponseEntity<Map<String, Object>> refuse(HttpStatus status, String code) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("code", code));
    }
}
