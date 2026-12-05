package com.eqms.service.backup;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.util.AuditChanges;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Time;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The settings of backup monitoring (DEC-BACKUP-2026-12-04-01): the rehearsal interval the Admin sets (BR-24), the alert limits, the addresses
 * the backup server may send from, and the report key. The key is shown once when it is made and kept only as its SHA-256, so nobody can read
 * it back; a new key replaces the old one at once. Every change is in the Audit Trail with the reason given.
 */
@Service
public class BackupMonitoringSettingsService {

    public static final String ENTITY = "BACKUP_MONITORING_SETTINGS";
    static final UUID ENTITY_ID = UUID.nameUUIDFromBytes("backup-monitoring-settings".getBytes(StandardCharsets.UTF_8));
    private static final String ENTITY_NAME = "Backup Monitoring Settings";
    private static final int MAX_REASON = 500;
    private static final int MAX_SOURCES = 20;

    public record Settings(int rehearsalIntervalMonths, LocalTime nightlyDeadline, int walMaxAgeMinutes, int replicationMaxAgeHours,
                           int nasWarningPercent, int nasCriticalPercent, List<String> allowedSources, String keyHint,
                           java.time.Instant keyCreatedAt, String keyCreatedBy, boolean keySet, int version, java.time.Instant updatedAt,
                           String updatedBy) {
    }

    public record SettingsWrite(Integer rehearsalIntervalMonths, String nightlyDeadline, Integer walMaxAgeMinutes, Integer replicationMaxAgeHours,
                                Integer nasWarningPercent, Integer nasCriticalPercent, List<String> allowedSources, Integer version, String reason) {
    }

    public record KeyWrite(Integer version, String reason) {
    }

    private final JdbcTemplate jdbc;
    private final AuditTrailService audit;
    private final SecureRandom random = new SecureRandom();

    public BackupMonitoringSettingsService(JdbcTemplate jdbc, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    public Settings get() {
        return jdbc.queryForObject("""
                select s.rehearsal_interval_months, s.nightly_deadline, s.wal_max_age_minutes, s.replication_max_age_hours, s.nas_warning_percent,
                       s.nas_critical_percent, s.allowed_sources, s.report_key_hint, s.report_key_created_at, kc.full_name as key_by,
                       s.report_key_hash is not null as key_set, s.version, s.updated_at, ub.full_name as updated_by
                from backup_monitoring_settings s
                left join app_users kc on kc.id = s.report_key_created_by
                left join app_users ub on ub.id = s.updated_by
                where s.id = 1""", (rs, n) -> new Settings(
                rs.getInt(1), rs.getTime(2).toLocalTime(), rs.getInt(3), rs.getInt(4), rs.getInt(5), rs.getInt(6),
                sources(rs.getString(7)), rs.getString(8), rs.getTimestamp(9) == null ? null : rs.getTimestamp(9).toInstant(), rs.getString(10),
                rs.getBoolean(11), rs.getInt(12), rs.getTimestamp(13).toInstant(), rs.getString(14)));
    }

    public Map<String, Object> view() {
        Settings s = get();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rehearsalIntervalMonths", s.rehearsalIntervalMonths());
        out.put("nightlyDeadline", s.nightlyDeadline().toString());
        out.put("walMaxAgeMinutes", s.walMaxAgeMinutes());
        out.put("replicationMaxAgeHours", s.replicationMaxAgeHours());
        out.put("nasWarningPercent", s.nasWarningPercent());
        out.put("nasCriticalPercent", s.nasCriticalPercent());
        out.put("allowedSources", s.allowedSources());
        out.put("keySet", s.keySet());
        out.put("keyHint", s.keyHint());
        out.put("keyCreatedAt", s.keyCreatedAt() == null ? null : s.keyCreatedAt().toString());
        out.put("keyCreatedBy", s.keyCreatedBy());
        out.put("version", s.version());
        out.put("updatedAt", s.updatedAt().toString());
        out.put("updatedBy", s.updatedBy());
        return out;
    }

    @Transactional
    public Map<String, Object> update(UserAccount actor, SettingsWrite body) {
        if (body == null) throw bad("BACKUP_SETTINGS_INVALID");
        String reason = reason(body.reason());
        Settings before = lockFor(body.version());
        int interval = within(body.rehearsalIntervalMonths(), 1, 36, "BACKUP_SETTINGS_REHEARSAL_INTERVAL_INVALID");
        LocalTime deadline;
        try {
            deadline = LocalTime.parse(body.nightlyDeadline() == null ? "" : body.nightlyDeadline().trim());
        } catch (DateTimeParseException e) {
            throw bad("BACKUP_SETTINGS_DEADLINE_INVALID");
        }
        if (deadline.isBefore(LocalTime.of(1, 0)) || deadline.isAfter(LocalTime.of(12, 0))) throw bad("BACKUP_SETTINGS_DEADLINE_INVALID");
        int wal = within(body.walMaxAgeMinutes(), 10, 1440, "BACKUP_SETTINGS_WAL_AGE_INVALID");
        int replication = within(body.replicationMaxAgeHours(), 2, 168, "BACKUP_SETTINGS_REPLICATION_AGE_INVALID");
        int warning = within(body.nasWarningPercent(), 50, 99, "BACKUP_SETTINGS_NAS_LEVEL_INVALID");
        int critical = within(body.nasCriticalPercent(), 51, 99, "BACKUP_SETTINGS_NAS_LEVEL_INVALID");
        if (warning >= critical) throw bad("BACKUP_SETTINGS_NAS_LEVEL_ORDER");
        List<String> sources = new ArrayList<>();
        for (String raw : body.allowedSources() == null ? List.<String>of() : body.allowedSources()) {
            String value = raw == null ? "" : raw.trim();
            if (value.isEmpty()) continue;
            if (parseSource(value) == null) throw bad("BACKUP_SETTINGS_SOURCE_INVALID");
            if (!sources.contains(value)) sources.add(value);
        }
        if (sources.size() > MAX_SOURCES) throw bad("BACKUP_SETTINGS_SOURCE_INVALID");
        String joined = String.join(",", sources);
        if (joined.length() > 1000) throw bad("BACKUP_SETTINGS_SOURCE_INVALID");

        jdbc.update("""
                update backup_monitoring_settings set rehearsal_interval_months = ?, nightly_deadline = ?, wal_max_age_minutes = ?,
                    replication_max_age_hours = ?, nas_warning_percent = ?, nas_critical_percent = ?, allowed_sources = ?,
                    version = version + 1, updated_at = now(), updated_by = ?
                where id = 1""", interval, Time.valueOf(deadline), wal, replication, warning, critical, joined, actor.getId());

        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        change(changes, "Rehearsal Interval (Months)", before.rehearsalIntervalMonths(), interval);
        change(changes, "Nightly Backup Deadline", before.nightlyDeadline().toString(), deadline.toString());
        change(changes, "WAL Alert After (Minutes)", before.walMaxAgeMinutes(), wal);
        change(changes, "NAS2 Copy Alert After (Hours)", before.replicationMaxAgeHours(), replication);
        change(changes, "NAS Warning Level (%)", before.nasWarningPercent(), warning);
        change(changes, "NAS Critical Level (%)", before.nasCriticalPercent(), critical);
        change(changes, "Allowed Senders", String.join(", ", before.allowedSources()), String.join(", ", sources));
        changes.addAll(AuditChanges.reason("Reason", reason));
        audit.logAs(actor, ENTITY, ENTITY_NAME, ENTITY_ID, "BACKUP_MONITORING_SETTINGS_UPDATED", null, null,
                "Changed the backup monitoring settings. Reason: " + reason, changes);
        return view();
    }

    /** Makes a new report key and returns it; it is never shown again. The old key stops working at once. */
    @Transactional
    public Map<String, Object> newKey(UserAccount actor, KeyWrite body) {
        String reason = reason(body == null ? null : body.reason());
        Settings before = lockFor(body == null ? null : body.version());
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String key = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String hint = key.substring(key.length() - 4);
        jdbc.update("""
                update backup_monitoring_settings set report_key_hash = ?, report_key_hint = ?, report_key_created_at = now(), report_key_created_by = ?,
                    version = version + 1, updated_at = now(), updated_by = ? where id = 1""", sha256(key), hint, actor.getId(), actor.getId());
        audit.logAs(actor, ENTITY, ENTITY_NAME, ENTITY_ID, before.keySet() ? "BACKUP_REPORT_KEY_REPLACED" : "BACKUP_REPORT_KEY_CREATED", null, null,
                (before.keySet() ? "Replaced" : "Made") + " the backup report key (ends with " + hint + "). Reason: " + reason,
                AuditChanges.with("Reason", reason, AuditChanges.of("Report Key", before.keySet() ? "…" + before.keyHint() : null, "…" + hint)));
        Map<String, Object> out = view();
        out.put("key", key);
        return out;
    }

    /** Takes the key away: no report is accepted until a new key is made. */
    @Transactional
    public Map<String, Object> revokeKey(UserAccount actor, KeyWrite body) {
        String reason = reason(body == null ? null : body.reason());
        Settings before = lockFor(body == null ? null : body.version());
        if (!before.keySet()) throw new ResponseStatusException(HttpStatus.CONFLICT, "BACKUP_REPORT_KEY_NOT_SET");
        jdbc.update("""
                update backup_monitoring_settings set report_key_hash = null, report_key_hint = null, report_key_created_at = null, report_key_created_by = null,
                    version = version + 1, updated_at = now(), updated_by = ? where id = 1""", actor.getId());
        audit.logAs(actor, ENTITY, ENTITY_NAME, ENTITY_ID, "BACKUP_REPORT_KEY_REVOKED", null, null,
                "Withdrew the backup report key (ended with " + before.keyHint() + "). Reason: " + reason,
                AuditChanges.with("Reason", reason, AuditChanges.of("Report Key", "…" + before.keyHint(), null)));
        return view();
    }

    /** True when the key matches the stored one (compared in constant time). */
    public boolean keyMatches(String key) {
        if (key == null || key.isBlank() || key.length() > 200) return false;
        List<String> stored = jdbc.queryForList("select report_key_hash from backup_monitoring_settings where id = 1 and report_key_hash is not null", String.class);
        if (stored.isEmpty()) return false;
        return MessageDigest.isEqual(stored.getFirst().getBytes(StandardCharsets.US_ASCII), sha256(key.trim()).getBytes(StandardCharsets.US_ASCII));
    }

    /** True when the address is one of the allowed senders (an address or a CIDR range). An empty list allows nobody. */
    public boolean sourceAllowed(String address) {
        InetAddress remote;
        try {
            remote = address == null ? null : InetAddress.getByName(address);
        } catch (UnknownHostException e) {
            return false;
        }
        if (remote == null) return false;
        for (String source : get().allowedSources()) {
            Source parsed = parseSource(source);
            if (parsed != null && parsed.contains(remote)) return true;
        }
        return false;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------------

    private Settings lockFor(Integer version) {
        jdbc.queryForObject("select version from backup_monitoring_settings where id = 1 for update", Integer.class);
        Settings current = get();
        if (version == null || version != current.version()) throw new ResponseStatusException(HttpStatus.CONFLICT, "BACKUP_SETTINGS_CHANGED");
        return current;
    }

    private static void change(List<AuditTrailChangeResponse> changes, String field, Object before, Object after) {
        if (!String.valueOf(before).equals(String.valueOf(after))) changes.add(AuditChanges.of(field, before, after));
    }

    private static String reason(String text) {
        String reason = text == null ? "" : text.trim();
        if (reason.isEmpty() || reason.length() > MAX_REASON) throw bad("BACKUP_SETTINGS_REASON_REQUIRED");
        return reason;
    }

    private static int within(Integer value, int min, int max, String code) {
        if (value == null || value < min || value > max) throw bad(code);
        return value;
    }

    private static ResponseStatusException bad(String code) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, code);
    }

    static List<String> sources(String joined) {
        List<String> out = new ArrayList<>();
        if (joined == null) return out;
        for (String part : joined.split(",")) if (!part.isBlank()) out.add(part.trim());
        return out;
    }

    static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    record Source(byte[] network, int bits) {
        boolean contains(InetAddress address) {
            byte[] candidate = address.getAddress();
            if (candidate.length != network.length) return false;
            int full = bits / 8, rest = bits % 8;
            for (int i = 0; i < full; i++) if (candidate[i] != network[i]) return false;
            if (rest == 0) return true;
            int mask = (0xFF << (8 - rest)) & 0xFF;
            return (candidate[full] & mask) == (network[full] & mask);
        }
    }

    /** An IPv4/IPv6 address or CIDR range written as numbers (no host names: nothing is looked up). */
    static Source parseSource(String text) {
        if (text == null || text.isBlank() || text.length() > 50 || !text.matches("[0-9a-fA-F:.]+(/[0-9]{1,3})?")) return null;
        String[] parts = text.split("/", 2);
        try {
            if (!parts[0].contains(":") && !parts[0].matches("([0-9]{1,3}\\.){3}[0-9]{1,3}")) return null;
            byte[] address = InetAddress.getByName(parts[0]).getAddress();
            int max = address.length * 8;
            int bits = parts.length == 2 ? Integer.parseInt(parts[1]) : max;
            if (bits < 8 || bits > max) return null;
            return new Source(address, bits);
        } catch (UnknownHostException | NumberFormatException e) {
            return null;
        }
    }
}
