package com.eqms.util;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * What the "from" and "to" status of an audit entry may hold. Some callers kept something else there: a training number, a form number, a date, a code pattern, a
 * checksum, a list of settings, a position, the text of a comment. Such a value is not a status: it is written as a change of the entry, under its own name
 * ("Session Date", "Training Number"), so the Status column and the "Status" row of the detail show only statuses (AUDIT-STATUS-VALUES-2026-12-18).
 */
public final class AuditStatusValue {
    private AuditStatusValue() {
    }

    private static final Pattern DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}.*");
    private static final Pattern CHECKSUM = Pattern.compile("^[0-9a-fA-F]{16,}$");
    private static final Pattern VERSION = Pattern.compile(".*\\d+\\.\\d+.*");
    private static final Pattern SPECIAL = Pattern.compile(".*[=/{}].*");
    private static final Pattern UUID_TEXT = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

    /** Actions whose two values are always words or numbers of their own, whatever they look like. */
    private static final Set<String> NOT_STATUS_ACTIONS = Set.of("REVIEW_COMMENT_UPDATED", "REVIEW_COMMENT_DELETED", "TRAINING_PERSON_POSITION_SET");

    /** The name of the value, by the action that wrote it. */
    private static final Map<String, String> FIELD_BY_ACTION = Map.ofEntries(
            Map.entry("TRAINING_EXAM_PACK_PRINTED", "Exam Pack"),
            Map.entry("TRAINING_PAPER_PACK_PRINTED", "Paper Pack"),
            Map.entry("TRAINING_SELF_READING_LIST_PRINTED", "Self-Reading List"),
            Map.entry("TRAINING_JOB_ASSIGNMENT_PRINTED_ON_PAPER", "Form Number"),
            Map.entry("TRAINING_REQUIREMENT_ACTIVITY_OPENED", "Training Number"),
            Map.entry("TRAINING_PERSONNEL_REVIEW_TRAINING_CREATED", "Training Number"),
            Map.entry("TRAINING_ASSESSMENT_CHOSEN", "Assessment"),
            Map.entry("TRAINING_ASSESSMENT_REMOVED", "Assessment"),
            Map.entry("TRAINING_ATTENDANCE_LIST_EXPORTED", "Form Template Version"),
            Map.entry("TRAINING_SESSION_POSTPONED", "Session Date"),
            Map.entry("TRAINING_DUE_DATE_MOVED", "Due Date"),
            Map.entry("TRAINING_REQUIREMENT_LINE_POSTPONED", "Next Training Date"),
            Map.entry("TRAINING_NON_WORKING_DAY_ADDED", "Non-Working Day"),
            Map.entry("TRAINING_NON_WORKING_DAY_REMOVED", "Non-Working Day"),
            Map.entry("TRAINING_CODE_RULE_UPDATED", "Code Rule"),
            Map.entry("TRAINING_PERSON_POSITION_SET", "Position"),
            Map.entry("REVIEW_COMMENT_UPDATED", "Comment"),
            Map.entry("REVIEW_COMMENT_DELETED", "Comment"));

    private static final Map<String, String> FIELD_BY_ENTITY = Map.of(
            "FORM_SETTINGS", "Form Settings",
            "EFORM_EDIT_SESSION", "Design Fields Checksum");

    private static String upper(String value) {
        return value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    }

    /** Whether one stored value can be a status. A blank one can (there is no status on that side). */
    public static boolean isStatus(String value) {
        if (value == null || value.isBlank()) return true;
        String text = value.trim();
        return text.length() <= 40 && !SPECIAL.matcher(text).matches() && !DATE.matcher(text).matches() && !CHECKSUM.matcher(text).matches()
                && !VERSION.matcher(text).matches() && !UUID_TEXT.matcher(text).matches();
    }

    /** Whether the two values written with this action are statuses. */
    public static boolean arePair(String actionType, String from, String to) {
        return !NOT_STATUS_ACTIONS.contains(upper(actionType)) && isStatus(from) && isStatus(to);
    }

    /**
     * The change that carries two values that are not statuses, or null when there is nothing to keep: both are blank or identifiers (a UUID is never shown), or the
     * entry already lists a change with one of the values.
     */
    public static AuditTrailChangeResponse asChange(String entityType, String actionType, String from, String to, List<AuditTrailChangeResponse> changes) {
        String before = keep(from);
        String after = keep(to);
        if (before == null && after == null) return null;
        if (changes != null) {
            for (AuditTrailChangeResponse change : changes) {
                if (change == null) continue;
                if ((after != null && after.equals(trim(change.newValue()))) || (before != null && before.equals(trim(change.oldValue())))) return null;
            }
        }
        String field = FIELD_BY_ACTION.getOrDefault(upper(actionType), FIELD_BY_ENTITY.getOrDefault(upper(entityType), "Value"));
        return new AuditTrailChangeResponse(field, before, after);
    }

    private static String keep(String value) {
        String text = trim(value);
        return text == null || UUID_TEXT.matcher(text).matches() ? null : text;
    }

    private static String trim(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
