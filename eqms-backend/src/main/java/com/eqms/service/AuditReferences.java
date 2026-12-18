package com.eqms.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The words a person reads where the Audit Trail stores an identifier (AUDIT-NUMBER-2026-12-14): the number of the audit record (AUD.000123), the number of an
 * electronic signature, and the name of the person or the report schedule or file an identifier stands for.
 */
@Component
public class AuditReferences {

    private static final Pattern NUMBER = Pattern.compile("(?i)^\\s*AUD[-.]0*(\\d{1,18})\\s*$");

    private final JdbcTemplate jdbc;

    public AuditReferences(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public static String format(long number) {
        return String.format("AUD.%06d", number);
    }

    /** The audit number of each of these records. */
    public Map<UUID, String> numbers(Collection<UUID> auditLogIds) {
        Map<UUID, String> result = new HashMap<>();
        if (auditLogIds.isEmpty()) return result;
        jdbc.query("select audit_log_id, audit_no from audit_log_numbers where audit_log_id = any(?)",
                ps -> ps.setArray(1, ps.getConnection().createArrayOf("uuid", auditLogIds.toArray())),
                rs -> {
                    result.put(rs.getObject(1, UUID.class), format(rs.getLong(2)));
                });
        return result;
    }

    /** The record a typed audit number stands for, or null when the text is not one or no record has it. */
    public UUID recordNumbered(String text) {
        Matcher m = NUMBER.matcher(text == null ? "" : text);
        if (!m.matches()) return null;
        List<UUID> ids = jdbc.queryForList("select audit_log_id from audit_log_numbers where audit_no = ?", UUID.class, Long.parseLong(m.group(1)));
        return ids.isEmpty() ? null : ids.get(0);
    }

    /** The number of each of these electronic signatures (ESIG-2026-000156). */
    public Map<UUID, String> signatureNumbers(Collection<UUID> signatureIds) {
        Map<UUID, String> result = new HashMap<>();
        if (signatureIds.isEmpty()) return result;
        jdbc.query("select id, signature_id from electronic_signatures where id = any(?)",
                ps -> ps.setArray(1, ps.getConnection().createArrayOf("uuid", signatureIds.toArray())),
                rs -> {
                    result.put(rs.getObject(1, UUID.class), rs.getString(2));
                });
        return result;
    }

    /** What a signature stands for, who gave it and when: what was recorded at signing, not the account as it is now. */
    public record Manifestation(String meaning, String signerName, java.time.Instant signedAt, String reason) {
    }

    public Manifestation manifestation(UUID signatureId) {
        if (signatureId == null) return null;
        return jdbc.query("select s.meaning, m.display_name, s.full_name, s.signed_at, s.reason from electronic_signatures s "
                        + "left join electronic_signature_meanings m on upper(m.code) = upper(s.meaning) where s.id = ?",
                ps -> ps.setObject(1, signatureId),
                rs -> rs.next() ? new Manifestation(
                        rs.getString(2) != null ? rs.getString(2) : words(rs.getString(1)),
                        rs.getString(3),
                        rs.getTimestamp(4).toInstant(),
                        rs.getString(5)) : null);
    }

    /** A meaning code with no configured name, in words: TRAINING_LIST_VERIFIED -> "Training list verified". */
    private static String words(String code) {
        String text = code.replace('_', ' ').toLowerCase(java.util.Locale.ROOT).trim();
        return text.isEmpty() ? text : Character.toUpperCase(text.charAt(0)) + text.substring(1);
    }

    public String personName(UUID userId) {
        return first("select full_name from app_users where id = ?", userId);
    }

    public String reportScheduleNumber(UUID id) {
        return first("select coalesce(schedule_number, name) from report_schedules where id = ?", id);
    }

    public String reportFileName(UUID id) {
        return first("select generated_filename from report_artifacts where id = ?", id);
    }

    private String first(String sql, UUID id) {
        if (id == null) return null;
        List<String> found = jdbc.queryForList(sql, String.class, id);
        return found.isEmpty() ? null : found.get(0);
    }
}
