package com.eqms.service.backup;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ObjectNumberService;
import com.eqms.service.SecurityChangeSignatureService;
import com.eqms.util.AuditChanges;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Restore records (DEC-BACKUP-2026-12-04-01): each restore rehearsal and each production restore that restore.sh reported is recorded by a person
 * who says why it was done and what they saw, and then approved or rejected by another person with an electronic signature. The facts (what was
 * restored, to when, and what the check found) come from the report the script sent and are never typed. A decided record does not change
 * again, and none is deleted (enforced in the database too).
 */
@Service
public class RestoreRecordService {

    public static final String ENTITY = "RESTORE_RECORD";
    public static final String MEANING_APPROVE = "BACKUP_RESTORE_RECORD_APPROVE";
    public static final String MEANING_REJECT = "BACKUP_RESTORE_RECORD_REJECT";
    static final Set<String> MODES = Set.of("REHEARSAL", "PRODUCTION");
    static final Set<String> RESULTS = Set.of("PASSED", "PASSED_WITH_EXCEPTIONS", "FAILED");
    static final Set<String> STATUSES = Set.of("PENDING_APPROVAL", "APPROVED", "REJECTED");
    private static final Pattern NUMBER = Pattern.compile("^[A-Z0-9][A-Z0-9-]{2,39}$");
    private static final Map<String, String> SORTS = Map.of(
            "performedAt", "rr.performed_at", "recordNumber", "rr.record_number", "mode", "rr.mode", "result", "rr.result",
            "status", "rr.status", "recordedAt", "rr.recorded_at", "decidedAt", "rr.decided_at");

    public record CreateBody(String reportNumber, String reason, String notes) {
    }

    public record DecisionBody(String decision, String comment, Integer version, String signatureToken) {
    }

    private final JdbcTemplate jdbc;
    private final ObjectNumberService numbers;
    private final AuditTrailService audit;
    private final SecurityChangeSignatureService signatures;
    private final TransactionTemplate tx;
    private final BackupReportService reports;

    public RestoreRecordService(JdbcTemplate jdbc, ObjectNumberService numbers, AuditTrailService audit, SecurityChangeSignatureService signatures,
                                TransactionTemplate tx, BackupReportService reports) {
        this.jdbc = jdbc;
        this.numbers = numbers;
        this.audit = audit;
        this.signatures = signatures;
        this.tx = tx;
        this.reports = reports;
    }

    /** The restore reports not recorded yet, newest first: what a person can record. */
    public List<Map<String, Object>> candidates() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("""
                select r.report_number, r.status, r.started_at, r.finished_at, r.location, r.host, r.details::text as details_text
                from backup_reports r left join restore_records rr on rr.backup_report_id = r.id
                where r.kind = 'RESTORE' and rr.id is null order by r.started_at desc limit 50""")) {
            JsonNode d = details(row.get("details_text"));
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("reportNumber", row.get("report_number"));
            c.put("result", row.get("status"));
            c.put("mode", mode(d));
            c.put("startedAt", BackupReportService.instant(row.get("started_at")));
            c.put("finishedAt", BackupReportService.instant(row.get("finished_at")));
            c.put("database", d.path("database").asText(null));
            c.put("targetTime", d.path("targetTime").asText(null));
            c.put("files", d.path("files").asText(null));
            c.put("evidence", row.get("location"));
            out.add(c);
        }
        return out;
    }

    public Map<String, Object> create(UserAccount actor, CreateBody body) {
        if (body == null || body.reportNumber() == null || !NUMBER.matcher(body.reportNumber()).matches()) throw bad("RESTORE_RECORD_REPORT_REQUIRED");
        String reason = trimmed(body.reason());
        if (reason.isEmpty() || reason.length() > 1000) throw bad("RESTORE_RECORD_REASON_REQUIRED");
        String notes = trimmed(body.notes());
        if (notes.length() > 2000) throw bad("RESTORE_RECORD_NOTES_TOO_LONG");
        String number = tx.execute(status -> {
            List<Map<String, Object>> rows = jdbc.queryForList("select r.id, r.kind, r.status, r.started_at, r.details::text as details_text from backup_reports r "
                    + "where r.report_number = ? for update", body.reportNumber());
            if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "BACKUP_REPORT_NOT_FOUND");
            Map<String, Object> report = rows.getFirst();
            if (!"RESTORE".equals(report.get("kind"))) throw bad("RESTORE_RECORD_REPORT_NOT_RESTORE");
            UUID reportId = BackupReportService.uuid(report.get("id"));
            Integer taken = jdbc.queryForObject("select count(*) from restore_records where backup_report_id = ?", Integer.class, reportId);
            if (taken != null && taken > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "RESTORE_RECORD_ALREADY_RECORDED");
            String mode = mode(details(report.get("details_text")));
            String result = String.valueOf(report.get("status"));
            if (!MODES.contains(mode) || !RESULTS.contains(result)) throw bad("RESTORE_RECORD_REPORT_INVALID");
            String recordNumber = numbers.allocate(ObjectNumberService.RESTORE_RECORD_KIND);
            UUID id = UUID.randomUUID();
            jdbc.update("""
                    insert into restore_records (id, record_number, backup_report_id, mode, result, performed_at, reason, notes, recorded_by)
                    values (?, ?, ?, ?, ?, ?, ?, ?, ?)""", id, recordNumber, reportId, mode, result, report.get("started_at"), reason,
                    notes.isEmpty() ? null : notes, actor.getId());
            audit.logAs(actor, ENTITY, recordNumber, id, "RESTORE_RECORD_CREATED", null, "PENDING_APPROVAL",
                    "Recorded the " + ("REHEARSAL".equals(mode) ? "restore rehearsal" : "production restore") + " of report " + body.reportNumber()
                            + " (result " + result + "). Reason: " + reason,
                    AuditChanges.with("Notes", notes, AuditChanges.of("Report", null, body.reportNumber()), AuditChanges.of("Restore Type", null, mode),
                            AuditChanges.of("Result", null, result), AuditChanges.of("Reason", null, reason)));
            return recordNumber;
        });
        return detail(number);
    }

    public Map<String, Object> decide(UserAccount actor, String recordNumber, DecisionBody body) {
        if (recordNumber == null || !NUMBER.matcher(recordNumber).matches()) throw notFound();
        if (body == null || (!"APPROVED".equals(body.decision()) && !"REJECTED".equals(body.decision()))) throw bad("RESTORE_RECORD_DECISION_INVALID");
        String comment = trimmed(body.comment());
        if ("REJECTED".equals(body.decision()) && comment.isEmpty()) throw bad("RESTORE_RECORD_COMMENT_REQUIRED");
        if (comment.length() > 1000) throw bad("RESTORE_RECORD_COMMENT_TOO_LONG");
        // the signature is checked before anything changes, so a refused signature leaves no trace
        signatures.requireValidToken(actor, body.signatureToken());
        tx.executeWithoutResult(status -> {
            List<Map<String, Object>> rows = jdbc.queryForList("select id, status, recorded_by, version from restore_records where record_number = ? for update", recordNumber);
            if (rows.isEmpty()) throw notFound();
            Map<String, Object> row = rows.getFirst();
            UUID id = BackupReportService.uuid(row.get("id"));
            if (actor.getId().equals(BackupReportService.uuid(row.get("recorded_by")))) throw new AccessDeniedException("RESTORE_RECORD_SELF_DECISION");
            if (!"PENDING_APPROVAL".equals(row.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "RESTORE_RECORD_ALREADY_DECIDED");
            if (body.version() == null || body.version() != ((Number) row.get("version")).intValue()) throw new ResponseStatusException(HttpStatus.CONFLICT, "RESTORE_RECORD_CHANGED");
            boolean approve = "APPROVED".equals(body.decision());
            ElectronicSignature signature = signatures.record(actor, body.signatureToken(), approve ? MEANING_APPROVE : MEANING_REJECT, ENTITY, id, recordNumber,
                    comment.isEmpty() ? null : comment, "PENDING_APPROVAL", body.decision());
            jdbc.update("update restore_records set status = ?, decided_by = ?, decided_at = now(), decision_comment = ?, signature_id = ?, version = version + 1 where id = ?",
                    body.decision(), actor.getId(), comment.isEmpty() ? null : comment, signature == null ? null : signature.getSignatureId(), id);
            audit.logAs(actor, ENTITY, recordNumber, id, approve ? "RESTORE_RECORD_APPROVED" : "RESTORE_RECORD_REJECTED", "PENDING_APPROVAL", body.decision(),
                    (approve ? "Approved" : "Rejected") + " restore record " + recordNumber + (comment.isEmpty() ? "." : ". Comment: " + comment),
                    AuditChanges.with("Comment", comment, AuditChanges.of("Status", "PENDING_APPROVAL", body.decision())), signature == null ? null : signature.getId());
        });
        return detail(recordNumber);
    }

    public Map<String, Object> page(String search, String mode, String result, String status, String performedFrom, String performedTo,
                                    String sortBy, String sortDirection, int page, int limit) {
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(rr.record_number) like eqms_fold(?) escape '\\' or eqms_fold(r.report_number) like eqms_fold(?) escape '\\'"
                    + " or eqms_fold(rr.reason) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(ub.full_name, '')) like eqms_fold(?) escape '\\'"
                    + " or eqms_fold(coalesce(db.full_name, '')) like eqms_fold(?) escape '\\')");
            for (int i = 0; i < 5; i++) args.add(like);
        }
        filter(where, args, "rr.mode", mode, MODES);
        filter(where, args, "rr.result", result, RESULTS);
        filter(where, args, "rr.status", status, STATUSES);
        LocalDate from = date(performedFrom), to = date(performedTo);
        if (from != null) {
            where.append(" and rr.performed_at >= ?");
            args.add(Timestamp.from(from.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        }
        if (to != null) {
            where.append(" and rr.performed_at < ?");
            args.add(Timestamp.from(to.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        }
        String from_ = " from restore_records rr join backup_reports r on r.id = rr.backup_report_id left join app_users ub on ub.id = rr.recorded_by"
                + " left join app_users db on db.id = rr.decided_by";
        Long total = jdbc.queryForObject("select count(*)" + from_ + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        long count = total == null ? 0 : total;
        int lastPage = (int) Math.max(1, (count + safeLimit - 1) / safeLimit);
        if (safePage > lastPage) safePage = lastPage;
        String column = sortBy == null ? null : SORTS.get(sortBy);
        String order = " order by " + (column == null ? "rr.performed_at" : column) + " " + ("asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc") + " nulls last, rr.record_number desc";
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("select rr.*, r.report_number, r.details::text as details_text, ub.full_name as recorded_by_name, "
                + "db.full_name as decided_by_name" + from_ + where + order + " limit ? offset ?", args.toArray())) {
            rows.add(summary(row));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("data", rows);
        out.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", lastPage));
        return out;
    }

    public Map<String, Object> detail(String recordNumber) {
        if (recordNumber == null || !NUMBER.matcher(recordNumber).matches()) throw notFound();
        List<Map<String, Object>> rows = jdbc.queryForList("""
                select rr.*, r.report_number, r.location, r.host, r.started_at as report_started_at, r.finished_at as report_finished_at,
                       r.details::text as details_text, ub.full_name as recorded_by_name, ub.username as recorded_by_username,
                       db.full_name as decided_by_name, db.username as decided_by_username
                from restore_records rr join backup_reports r on r.id = rr.backup_report_id
                left join app_users ub on ub.id = rr.recorded_by left join app_users db on db.id = rr.decided_by
                where rr.record_number = ?""", recordNumber);
        if (rows.isEmpty()) throw notFound();
        Map<String, Object> row = rows.getFirst();
        Map<String, Object> out = summary(row);
        JsonNode d = details(row.get("details_text"));
        out.put("notes", row.get("notes"));
        out.put("decisionComment", row.get("decision_comment"));
        out.put("signatureId", row.get("signature_id"));
        out.put("version", row.get("version"));
        out.put("recordedByUsername", row.get("recorded_by_username"));
        out.put("decidedByUsername", row.get("decided_by_username"));
        out.put("finishedAt", BackupReportService.instant(row.get("report_finished_at")));
        out.put("evidence", row.get("location"));
        out.put("host", row.get("host"));
        out.put("files", d.path("files").asText(null));
        out.put("serverVersion", d.path("serverVersion").asText(null));
        out.put("lastAuditEntry", d.path("lastAuditEntry").asText(null));
        for (String f : List.of("referenced", "missing", "acceptedMissing", "contentChecked", "differs")) {
            out.put(f, d.path(f).isNumber() ? d.path(f).asLong() : null);
        }
        out.put("rowCounts", d.path("rowCounts").isObject() ? d.path("rowCounts") : null);
        out.put("message", d.path("message").asText(null));
        return out;
    }

    private Map<String, Object> summary(Map<String, Object> row) {
        JsonNode d = details(row.get("details_text"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("recordNumber", row.get("record_number"));
        out.put("reportNumber", row.get("report_number"));
        out.put("mode", row.get("mode"));
        out.put("result", row.get("result"));
        out.put("status", row.get("status"));
        out.put("performedAt", BackupReportService.instant(row.get("performed_at")));
        out.put("database", d.path("database").asText(null));
        out.put("targetTime", d.path("targetTime").asText(null));
        out.put("reason", row.get("reason"));
        out.put("recordedBy", row.get("recorded_by_name"));
        out.put("recordedAt", BackupReportService.instant(row.get("recorded_at")));
        out.put("decidedBy", row.get("decided_by_name"));
        out.put("decidedAt", BackupReportService.instant(row.get("decided_at")));
        return out;
    }

    /** The newest approved rehearsal that worked (a failed one, even approved, does not count as a rehearsal done). */
    public Map<String, Object> lastGoodRehearsal() {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                select record_number, performed_at, result from restore_records
                where mode = 'REHEARSAL' and status = 'APPROVED' and result in ('PASSED', 'PASSED_WITH_EXCEPTIONS')
                order by performed_at desc limit 1""");
        return rows.isEmpty() ? null : rows.getFirst();
    }

    public List<Map<String, Object>> pendingApproval() {
        return jdbc.queryForList("select record_number, mode, result, performed_at, recorded_at from restore_records where status = 'PENDING_APPROVAL' order by recorded_at");
    }

    // ------------------------------------------------------------------------------------------------------------------------------ helpers

    private JsonNode details(Object text) {
        try {
            return text == null ? reports.json().createObjectNode() : reports.json().readTree(String.valueOf(text));
        } catch (JsonProcessingException e) {
            return reports.json().createObjectNode();
        }
    }

    static String mode(JsonNode d) {
        String mode = d.path("mode").asText("");
        return "rehearsal".equals(mode) ? "REHEARSAL" : "production".equals(mode) ? "PRODUCTION" : "";
    }

    private static void filter(StringBuilder where, List<Object> args, String column, String value, Set<String> allowed) {
        if (value == null || value.isBlank()) return;
        if (!allowed.contains(value)) throw bad("RESTORE_RECORD_FILTER_INVALID");
        where.append(" and ").append(column).append(" = ?");
        args.add(value);
    }

    private static LocalDate date(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException e) {
            throw bad("DATE_INVALID");
        }
    }

    private static String trimmed(String value) {
        return value == null ? "" : value.trim();
    }

    private static ResponseStatusException bad(String code) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, code);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "RESTORE_RECORD_NOT_FOUND");
    }
}
