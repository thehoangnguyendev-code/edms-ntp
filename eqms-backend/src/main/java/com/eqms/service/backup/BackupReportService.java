package com.eqms.service.backup;

import com.eqms.service.ObjectNumberService;
import com.eqms.util.DateTimeFormatUtils;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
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
 * The reports the server's backup jobs send (DEC-BACKUP-2026-12-04-01) and what the Backup Overview shows from them. A report is kept as it
 * came and never changed; the same report sent twice is kept once. The WAL is not reported by a job: it is read from PostgreSQL itself
 * (pg_stat_archiver), which is where the truth about the archive is.
 */
@Service
public class BackupReportService {

    public static final Set<String> KINDS = Set.of("DB", "FILES", "REPLICATE", "RESTORE");
    static final Set<String> JOB_STATUSES = Set.of("SUCCESS", "WARNING", "FAILED");
    static final Set<String> RESTORE_STATUSES = Set.of("PASSED", "PASSED_WITH_EXCEPTIONS", "FAILED");
    private static final Pattern REPORT_ID = Pattern.compile("^[0-9]{8}-[0-9]{6}-(DB|FILES|REPLICATE|RESTORE)-[0-9A-Za-z]{1,16}$");
    private static final Pattern REPORT_NUMBER = Pattern.compile("^[A-Z0-9][A-Z0-9-]{2,39}$");
    private static final int MAX_DETAILS = 20_000;
    private static final Map<String, String> SORTS = Map.of(
            "startedAt", "r.started_at", "reportNumber", "r.report_number", "kind", "r.kind", "status", "r.status",
            "sizeBytes", "r.size_bytes", "receivedAt", "r.received_at", "finishedAt", "r.finished_at");

    private final JdbcTemplate jdbc;
    private final ObjectNumberService numbers;
    private final ObjectMapper json;
    private final BackupMonitoringSettingsService settings;

    public BackupReportService(JdbcTemplate jdbc, ObjectNumberService numbers, ObjectMapper json, BackupMonitoringSettingsService settings) {
        this.jdbc = jdbc;
        this.numbers = numbers;
        this.json = json;
        this.settings = settings;
    }

    // ------------------------------------------------------------------------------------------------------------------------------- intake

    public record Received(String reportNumber, boolean duplicate) {
    }

    /** Keeps one report. The caller has checked the key and the sender's address. */
    @Transactional
    public Received receive(JsonNode body, String sender) {
        if (body == null || !body.isObject()) throw bad("BACKUP_REPORT_INVALID");
        String sourceId = text(body, "reportId", 80, true);
        if (!REPORT_ID.matcher(sourceId).matches()) throw bad("BACKUP_REPORT_ID_INVALID");
        List<String> existing = jdbc.queryForList("select report_number from backup_reports where source_report_id = ?", String.class, sourceId);
        if (!existing.isEmpty()) return new Received(existing.getFirst(), true);

        String kind = text(body, "kind", 20, true);
        if (!KINDS.contains(kind) || !sourceId.contains("-" + kind + "-")) throw bad("BACKUP_REPORT_KIND_INVALID");
        String status = text(body, "status", 30, true);
        if (!("RESTORE".equals(kind) ? RESTORE_STATUSES : JOB_STATUSES).contains(status)) throw bad("BACKUP_REPORT_STATUS_INVALID");
        Instant started = time(body, "startedAt");
        Instant finished = time(body, "finishedAt");
        if (started == null || finished == null || finished.isBefore(started)) throw bad("BACKUP_REPORT_TIME_INVALID");
        if (finished.isAfter(Instant.now().plusSeconds(600))) throw bad("BACKUP_REPORT_TIME_INVALID");
        JsonNode details = body.path("details");
        if (!details.isMissingNode() && !details.isNull() && !details.isObject()) throw bad("BACKUP_REPORT_DETAILS_INVALID");
        String detailsText;
        try {
            detailsText = details.isObject() ? json.writeValueAsString(details) : "{}";
        } catch (JsonProcessingException e) {
            throw bad("BACKUP_REPORT_DETAILS_INVALID");
        }
        if (detailsText.length() > MAX_DETAILS) throw bad("BACKUP_REPORT_DETAILS_INVALID");
        if ("RESTORE".equals(kind)) requireRestoreDetails(details);

        String number = numbers.allocate(ObjectNumberService.BACKUP_REPORT_KIND);
        try {
            jdbc.update("""
                    insert into backup_reports (report_number, source_report_id, kind, status, started_at, finished_at, location, size_bytes, file_count,
                        checksum, message, nas_free_bytes, nas_total_bytes, host, details, received_from)
                    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?)""",
                    number, sourceId, kind, status, Timestamp.from(started), Timestamp.from(finished), text(body, "location", 300, false),
                    count(body, "sizeBytes"), count(body, "fileCount"), text(body, "checksum", 128, false), text(body, "message", 1000, false),
                    count(body, "nasFreeBytes"), count(body, "nasTotalBytes"), text(body, "host", 120, false), detailsText, sender);
        } catch (DuplicateKeyException race) {
            // the same report sent twice at the same moment: the first one is kept
            return new Received(jdbc.queryForObject("select report_number from backup_reports where source_report_id = ?", String.class, sourceId), true);
        }
        return new Received(number, false);
    }

    /** A restore report must say what was restored, how and what the check found; a restore record is built from these figures only. */
    private static void requireRestoreDetails(JsonNode d) {
        String mode = d.path("mode").asText("");
        if (!"rehearsal".equals(mode) && !"production".equals(mode)) throw bad("BACKUP_REPORT_RESTORE_MODE_INVALID");
        if (!d.path("database").isTextual() || d.path("database").asText().length() > 80) throw bad("BACKUP_REPORT_DETAILS_INVALID");
        for (String field : List.of("referenced", "missing", "acceptedMissing", "contentChecked", "differs")) {
            JsonNode v = d.path(field);
            if (!v.isMissingNode() && !v.isNull() && (!v.canConvertToLong() || v.asLong() < 0)) throw bad("BACKUP_REPORT_DETAILS_INVALID");
        }
    }

    // --------------------------------------------------------------------------------------------------------------------------------- list

    @Transactional(readOnly = true)
    public Map<String, Object> page(String search, String kind, String status, String startedFrom, String startedTo, String sortBy, String sortDirection,
                                    int page, int limit) {
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(r.report_number) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.location, '')) like eqms_fold(?) escape '\\'"
                    + " or eqms_fold(coalesce(r.message, '')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.host, '')) like eqms_fold(?) escape '\\')");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        if (kind != null && !kind.isBlank()) {
            if (!KINDS.contains(kind)) throw bad("BACKUP_REPORT_KIND_INVALID");
            where.append(" and r.kind = ?");
            args.add(kind);
        }
        if (status != null && !status.isBlank()) {
            if (!JOB_STATUSES.contains(status) && !RESTORE_STATUSES.contains(status)) throw bad("BACKUP_REPORT_STATUS_INVALID");
            where.append(" and r.status = ?");
            args.add(status);
        }
        LocalDate from = date(startedFrom), to = date(startedTo);
        if (from != null) {
            where.append(" and r.started_at >= ?");
            args.add(Timestamp.from(from.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        }
        if (to != null) {
            where.append(" and r.started_at < ?");
            args.add(Timestamp.from(to.plusDays(1).atStartOfDay(DateTimeFormatUtils.ZONE).toInstant()));
        }
        Long total = jdbc.queryForObject("select count(*) from backup_reports r" + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        long count = total == null ? 0 : total;
        int lastPage = (int) Math.max(1, (count + safeLimit - 1) / safeLimit);
        if (safePage > lastPage) safePage = lastPage;
        String column = sortBy == null ? null : SORTS.get(sortBy);
        String order = " order by " + (column == null ? "r.started_at" : column) + " " + ("asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc") + " nulls last, r.report_number desc";
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("select r.*, rr.record_number from backup_reports r left join restore_records rr on rr.backup_report_id = r.id"
                + where + order + " limit ? offset ?", args.toArray())) {
            rows.add(summary(row));
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", rows);
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", lastPage));
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(String reportNumber) {
        if (reportNumber == null || !REPORT_NUMBER.matcher(reportNumber).matches()) throw notFound();
        List<Map<String, Object>> rows = jdbc.queryForList("select r.*, r.details::text as details_text, rr.record_number from backup_reports r "
                + "left join restore_records rr on rr.backup_report_id = r.id where r.report_number = ?", reportNumber);
        if (rows.isEmpty()) throw notFound();
        Map<String, Object> row = rows.getFirst();
        Map<String, Object> out = summary(row);
        out.put("checksum", row.get("checksum"));
        out.put("nasFreeBytes", row.get("nas_free_bytes"));
        out.put("nasTotalBytes", row.get("nas_total_bytes"));
        out.put("receivedFrom", row.get("received_from"));
        try {
            out.put("details", json.readTree(String.valueOf(row.get("details_text"))));
        } catch (JsonProcessingException e) {
            out.put("details", json.createObjectNode());
        }
        return out;
    }

    private static Map<String, Object> summary(Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("reportNumber", row.get("report_number"));
        out.put("kind", row.get("kind"));
        out.put("status", row.get("status"));
        out.put("startedAt", instant(row.get("started_at")));
        out.put("finishedAt", instant(row.get("finished_at")));
        Instant s = row.get("started_at") instanceof Timestamp a ? a.toInstant() : null;
        Instant f = row.get("finished_at") instanceof Timestamp b ? b.toInstant() : null;
        out.put("durationSeconds", s == null || f == null ? null : f.getEpochSecond() - s.getEpochSecond());
        out.put("location", row.get("location"));
        out.put("sizeBytes", row.get("size_bytes"));
        out.put("fileCount", row.get("file_count"));
        out.put("message", row.get("message"));
        out.put("host", row.get("host"));
        out.put("receivedAt", instant(row.get("received_at")));
        out.put("restoreRecordNumber", row.get("record_number"));
        return out;
    }

    // ----------------------------------------------------------------------------------------------------------------------------- overview

    /** The latest report of a kind, and the latest successful one (null when there is none). */
    Map<String, Object> latest(String kind, boolean successOnly) {
        List<Map<String, Object>> rows = jdbc.queryForList("select r.*, r.details::text as details_text from backup_reports r where r.kind = ?"
                + (successOnly ? " and r.status in ('SUCCESS', 'WARNING')" : "") + " order by r.started_at desc nulls last, r.received_at desc limit 1", kind);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** The WAL archive as PostgreSQL reports it. */
    public Map<String, Object> walArchive() {
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> row = jdbc.queryForMap("""
                select current_setting('archive_mode') as archive_mode, a.last_archived_wal, a.last_archived_time, a.failed_count,
                       a.last_failed_wal, a.last_failed_time, a.archived_count, now() as now
                from pg_stat_archiver a""");
        out.put("archiveMode", row.get("archive_mode"));
        out.put("lastArchivedWal", row.get("last_archived_wal"));
        out.put("lastArchivedAt", instant(row.get("last_archived_time")));
        out.put("failedCount", row.get("failed_count"));
        out.put("lastFailedWal", row.get("last_failed_wal"));
        out.put("lastFailedAt", instant(row.get("last_failed_time")));
        Instant last = row.get("last_archived_time") instanceof Timestamp t ? t.toInstant() : null;
        Instant lastFailed = row.get("last_failed_time") instanceof Timestamp t ? t.toInstant() : null;
        Instant now = ((Timestamp) row.get("now")).toInstant();
        out.put("minutesSinceLast", last == null ? null : (now.getEpochSecond() - last.getEpochSecond()) / 60);
        // failing now: the newest attempt failed (a failure after the last success)
        out.put("failing", lastFailed != null && (last == null || lastFailed.isAfter(last)));
        return out;
    }

    /** The night whose backups must exist by now: tonight's once the deadline has passed, otherwise the night before. */
    public ZonedDateTime expectedNightStart(java.time.LocalTime deadline, ZonedDateTime now) {
        LocalDate day = now.toLocalTime().isBefore(deadline) ? now.toLocalDate().minusDays(1) : now.toLocalDate();
        // a job may start a little before midnight when the timer fires early or a run of the night before ran late
        return day.atStartOfDay(DateTimeFormatUtils.ZONE).minusHours(2);
    }

    /** True when a report of the kind started in the night that begins at {@code nightStart}. */
    public Map<String, Object> reportOfNight(String kind, ZonedDateTime nightStart) {
        List<Map<String, Object>> rows = jdbc.queryForList("select r.*, r.details::text as details_text from backup_reports r where r.kind = ? and r.started_at >= ? "
                + "order by case when r.status = 'FAILED' then 1 else 0 end, r.started_at desc limit 1", kind, Timestamp.from(nightStart.toInstant()));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    // ------------------------------------------------------------------------------------------------------------------------------ helpers

    static String instant(Object value) {
        if (value instanceof Timestamp t) return t.toInstant().toString();
        if (value instanceof OffsetDateTime o) return o.toInstant().toString();
        return null;
    }

    private static String text(JsonNode body, String field, int max, boolean required) {
        JsonNode node = body.path(field);
        if (node.isMissingNode() || node.isNull() || (node.isTextual() && node.asText().isEmpty())) {
            if (required) throw bad("BACKUP_REPORT_FIELD_MISSING");
            return null;
        }
        if (!node.isTextual()) throw bad("BACKUP_REPORT_FIELD_INVALID");
        String value = node.asText();
        if (value.length() > max || value.chars().anyMatch(c -> c < 0x20 && c != '\n' && c != '\t')) throw bad("BACKUP_REPORT_FIELD_INVALID");
        return value;
    }

    private static Long count(JsonNode body, String field) {
        JsonNode node = body.path(field);
        if (node.isMissingNode() || node.isNull()) return null;
        if (!node.canConvertToLong() || !node.isIntegralNumber() || node.asLong() < 0) throw bad("BACKUP_REPORT_FIELD_INVALID");
        return node.asLong();
    }

    private static Instant time(JsonNode body, String field) {
        String value = text(body, field, 40, true);
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException e) {
            throw bad("BACKUP_REPORT_TIME_INVALID");
        }
    }

    private static LocalDate date(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException e) {
            throw bad("DATE_INVALID");
        }
    }

    static UUID uuid(Object value) {
        return value instanceof UUID u ? u : value == null ? null : UUID.fromString(String.valueOf(value));
    }

    private static ResponseStatusException bad(String code) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, code);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "BACKUP_REPORT_NOT_FOUND");
    }

    ObjectMapper json() {
        return json;
    }

    BackupMonitoringSettingsService settings() {
        return settings;
    }
}
