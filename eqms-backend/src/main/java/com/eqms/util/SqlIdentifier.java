package com.eqms.util;

import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * The only way a request value may become part of SQL as an identifier (a column or a table).
 *
 * <p>A value is looked up in a map written in the code: the request never carries the SQL. This is
 * what makes a dynamic ORDER BY safe: an unknown key selects the default order instead of reaching
 * the database. Identifiers that are not table/column names but whole expressions (a CASE used for
 * a label) also stay in the map written in the code.</p>
 */
public final class SqlIdentifier {
    private static final Pattern IDENTIFIER = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");

    private SqlIdentifier() {}

    /** The SQL written for the requested key, or null when the key is not one the code lists. */
    public static String allowed(String requested, Map<String, String> allowed) {
        Objects.requireNonNull(allowed, "allowed");
        return requested == null ? null : allowed.get(requested);
    }

    /** The SQL written for the requested key, or {@code fallback} when the key is unknown or missing. */
    public static String orDefault(String requested, Map<String, String> allowed, String fallback) {
        Objects.requireNonNull(fallback, "fallback");
        String column = allowed(requested, allowed);
        return column == null ? fallback : column;
    }

    /** The SQL written for the requested key; an unknown or missing key is refused. */
    public static String requireAllowed(String requested, Map<String, String> allowed) {
        return requireAllowed(requested, allowed, "SQL_IDENTIFIER_NOT_ALLOWED");
    }

    /** The SQL written for the requested key; an unknown or missing key is refused with {@code errorCode}. */
    public static String requireAllowed(String requested, Map<String, String> allowed, String errorCode) {
        String column = allowed(requested, allowed);
        if (column == null) throw new IllegalArgumentException(errorCode);
        return column;
    }

    /** A table or column name written in the code; anything else is refused before it can reach SQL. */
    public static String requireIdentifier(String value, String field) {
        return requireIdentifier(value, field, "SQL_IDENTIFIER_NOT_ALLOWED");
    }

    /** A table or column name written in the code; anything else is refused with {@code errorCode}. */
    public static String requireIdentifier(String value, String field, String errorCode) {
        if (value == null || !IDENTIFIER.matcher(value).matches()) {
            throw new IllegalArgumentException(errorCode + ": " + field);
        }
        return value;
    }
}
