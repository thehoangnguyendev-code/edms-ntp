package com.eqms.util;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Small builders of the field changes an Audit Trail entry carries (AUDIT-DETAIL-2026-11-17). A detail screen shows the change list; the system's own
 * description is shown only when there is none, so a reason or a note the person typed has to be one of the changes to be seen next to a status change.
 */
public final class AuditChanges {
    private AuditChanges() {
    }

    /** One change; a null side is a value that was not there. */
    public static AuditTrailChangeResponse of(String field, Object before, Object after) {
        return new AuditTrailChangeResponse(field, written(before), written(after));
    }

    /** A date or a moment is written in the one display format (dd/MM/yyyy); any other text is written as it is, a reason a person typed included. */
    private static String written(Object value) {
        return value == null ? null : DateTimeFormatUtils.display(value);
    }

    /**
     * Every field that differs between two views of one record, with its value before and after (AUDIT-OLD-NEW-2026-12-07). Pass what the screen shows
     * (a response record or a map with names, not ids): before = null records a creation, after = null records a deletion. Identifiers, technical
     * stamps and secrets are never written, so a view can be passed as it is and a field added to it later is audited without another change here.
     */
    public static List<AuditTrailChangeResponse> diff(Object before, Object after) {
        Map<String, Object> old = fields(before);
        Map<String, Object> now = fields(after);
        LinkedHashSet<String> names = new LinkedHashSet<>(old.keySet());
        names.addAll(now.keySet());
        List<AuditTrailChangeResponse> list = new ArrayList<>();
        for (String name : names) {
            Object was = old.get(name);
            Object is = now.get(name);
            if (Objects.equals(was, is)) continue;
            if (was instanceof List<?> || is instanceof List<?>) {
                // Of a list only what left and what came is written; a change of order alone writes both lists in full.
                List<String> removed = new ArrayList<>(items(was));
                List<String> added = new ArrayList<>(items(is));
                items(is).forEach(removed::remove);
                items(was).forEach(added::remove);
                if (removed.isEmpty() && added.isEmpty()) list.add(of(name, join(items(was)), join(items(is))));
                else list.add(of(name, join(removed), join(added)));
            } else {
                list.add(of(name, was, is));
            }
        }
        return list;
    }

    private static final ObjectMapper MAPPER = JsonMapper.builder().findAndAddModules().disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).build();
    private static final Pattern NOT_AUDITED = Pattern.compile(
            "^(id|.*Id|.*Ids|.*_id|version|versionNo|definitionVersion|createdAt|updatedAt|createdDate|modifiedDate|updatedDate|updatedOn|createdOn|lastUpdated.*|lastModified.*|createdBy|updatedBy|modifiedBy|created_at|updated_at|created_by|updated_by)$"
                    + "|(?i:.*(password|secret|token|keyhash|privatekey).*)");
    private static final Pattern UUID_VALUE = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    /** The audited fields of a view, by their shown name: a text, or the texts of a list. A record inside a record is written field by field. */
    private static Map<String, Object> fields(Object view) {
        Map<String, Object> result = new LinkedHashMap<>();
        if (view != null) collect("", MAPPER.convertValue(view, LinkedHashMap.class), result);
        return result;
    }

    private static void collect(String prefix, Map<?, ?> map, Map<String, Object> result) {
        map.forEach((key, value) -> {
            String raw = String.valueOf(key);
            if (NOT_AUDITED.matcher(raw).matches()) return;
            String name = prefix + label(raw);
            if (value instanceof Map<?, ?> nested) {
                collect(name + " / ", nested, result);
            } else if (value instanceof Collection<?> collection) {
                List<String> texts = collection.stream().map(AuditChanges::text).filter(Objects::nonNull).toList();
                if (!texts.isEmpty()) result.put(name, texts);
            } else {
                String text = text(value);
                if (text != null) result.put(name, text);
            }
        });
    }

    private static List<String> items(Object value) {
        return value instanceof List<?> list ? list.stream().map(String::valueOf).toList() : value == null ? List.of() : List.of(String.valueOf(value));
    }

    private static String join(List<String> items) {
        return blankToNull(String.join("; ", items));
    }

    private static String text(Object value) {
        if (value == null) return null;
        if (value instanceof Boolean flag) return flag ? "Yes" : "No";
        if (value instanceof Collection<?> items) {
            return join(items.stream().map(AuditChanges::text).filter(Objects::nonNull).toList());
        }
        if (value instanceof Map<?, ?> map) {
            return blankToNull(map.entrySet().stream()
                    .filter(entry -> !NOT_AUDITED.matcher(String.valueOf(entry.getKey())).matches() && text(entry.getValue()) != null)
                    .map(entry -> label(String.valueOf(entry.getKey())) + ": " + text(entry.getValue()))
                    .collect(Collectors.joining(", ")));
        }
        String text = String.valueOf(value);
        return UUID_VALUE.matcher(text).matches() ? null : blankToNull(DateTimeFormatUtils.normalizeText(text));
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text;
    }

    /** "businessUnit" and "business_unit" are written "Business Unit". */
    private static final Set<String> ACRONYMS = Set.of("QR", "PDF", "URL", "MFA", "DOCX", "SOP", "IP");

    private static String label(String name) {
        String spaced = name.replaceFirst("^is(?=[A-Z])", "").replace('_', ' ').replaceAll("(?<=[a-z0-9])(?=[A-Z])", " ");
        return Arrays.stream(spaced.split(" ")).filter(word -> !word.isEmpty())
                .map(word -> Character.toUpperCase(word.charAt(0)) + word.substring(1))
                .map(word -> ACRONYMS.contains(word.toUpperCase(Locale.ROOT)) ? word.toUpperCase(Locale.ROOT) : word)
                .collect(Collectors.joining(" "));
    }

    /** The reason or note a person wrote, as one change; nothing when it is blank. */
    public static List<AuditTrailChangeResponse> reason(String field, String text) {
        return text == null || text.isBlank() ? List.of() : List.of(of(field, null, text.trim()));
    }

    /** The given changes plus a reason or note when there is one. */
    public static List<AuditTrailChangeResponse> with(String reasonField, String text, AuditTrailChangeResponse... changes) {
        List<AuditTrailChangeResponse> list = new ArrayList<>(List.of(changes));
        list.addAll(reason(reasonField, text));
        return list;
    }
}
