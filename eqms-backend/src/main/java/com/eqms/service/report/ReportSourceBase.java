package com.eqms.service.report;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The common part of the Report Types added in REPORT-PHASE2-2026-12-06: the columns, their groups and the filters are declared once in the constructor of the type, and the rules every
 * type must keep are applied here, in one place: a filter is a stable code, every value reaches the SQL as a parameter, a free-text search escapes its wildcards, a date range is checked.
 * A type extends this class and writes only what is its own: the code, the name, the permissions, and the FROM and the data scope of its query.
 * Nothing in this class widens what a person may see: the scope of the template and the permissions of the type are applied by the caller of {@link #query}.
 */
abstract class ReportSourceBase implements ReportMetadataProvider {
    private final Map<String, String> columns = new LinkedHashMap<>();
    private final Map<String, String> labels = new LinkedHashMap<>();
    private final Map<String, String> groups = new LinkedHashMap<>();
    private final Set<String> sensitive = new LinkedHashSet<>();
    private final List<Map<String, String>> filters = new ArrayList<>();
    private final Map<String, String> filterColumns = new LinkedHashMap<>();
    private final Map<String, String> lookupColumns = new LinkedHashMap<>();
    private final Map<String, String> lookupSql = new LinkedHashMap<>();
    private final Map<String, String> dateSql = new LinkedHashMap<>();
    private final List<String> searchSql = new ArrayList<>();
    private final Set<String> dates = new LinkedHashSet<>();

    /** A column of the Core group (the one a new template allows from the start). */
    protected final void column(String code, String label, String sql) {
        columns.put(code, sql);
        labels.put(code, label);
    }

    /** A column of a named group of the field picker. */
    protected final void group(String group, String code, String label, String sql) {
        column(code, label, sql);
        groups.put(code, group);
    }

    /** A column that describes a person or a device: labelled Sensitive in the picker, and named in the Audit Trail of a run that exports it. */
    protected final void sensitive(String group, String code, String label, String sql) {
        group(group, code, label, sql);
        sensitive.add(code);
    }

    /** Marks a column as a date or moment (it can be grouped by in a chart and is shown as a date). */
    protected final void dateColumn(String code) {
        dates.add(code);
    }

    /** The free-text search over the given SQL expressions (the filter code is "search"). */
    protected final void search(String name, String... expressions) {
        filters.add(Map.of("code", "search", "name", name, "type", "TEXT"));
        searchSql.addAll(List.of(expressions));
    }

    /**
     * A filter on one value of a list. The code of the filter is also the code of the column whose text names the value (the contract of the template editor and of the run
     * dialog: the options are read from that column), and {@code identity} is the SQL that is compared with the value chosen.
     */
    protected final void lookup(String code, String name, String identity) {
        filters.add(Map.of("code", code, "name", name, "type", "LOOKUP"));
        filterColumns.put(code, code);
        lookupColumns.put(code, identity);
        lookupSql.put(code, identity);
    }

    /** A date range: the filters {@code prefixFrom} and {@code prefixTo}, on the SQL expression {@code daySql} (a date). */
    protected final void range(String prefix, String name, String columnCode, String daySql) {
        filters.add(Map.of("code", prefix + "From", "name", name + " from", "type", "DATE"));
        filters.add(Map.of("code", prefix + "To", "name", name + " to", "type", "DATE"));
        filterColumns.put(prefix + "From", columnCode);
        filterColumns.put(prefix + "To", columnCode);
        dateSql.put(prefix, daySql);
    }

    /** Refuses a filter the type does not have; call first in {@code query}. */
    protected final void check(Map<String, Object> given) {
        Set<String> permitted = new LinkedHashSet<>();
        for (Map<String, String> filter : filters) permitted.add(filter.get("code"));
        ReportQueryKit.checkFilters(given, permitted);
    }

    /** Adds the conditions of the filters the person gave; every value is a parameter. */
    protected final void apply(StringBuilder sql, List<Object> args, Map<String, Object> given) {
        String text = ReportQueryKit.text(given.get("search"));
        if (!text.isBlank() && !searchSql.isEmpty()) {
            List<String> parts = new ArrayList<>();
            String term = ReportQueryKit.likeTerm(text);
            for (String expression : searchSql) {
                parts.add("eqms_fold(coalesce(" + expression + "::text,'')) like eqms_fold(?) escape '\\'");
                args.add(term);
            }
            sql.append(" and (").append(String.join(" or ", parts)).append(")");
        }
        ReportQueryKit.equalsFilters(sql, args, given, lookupSql);
        for (Map.Entry<String, String> range : dateSql.entrySet()) ReportQueryKit.dates(sql, args, given, range.getKey(), range.getValue());
    }

    @Override public final Map<String, String> columns() { return columns; }
    @Override public final Map<String, String> labels() { return labels; }
    @Override public final Map<String, String> fieldGroups() { return groups; }
    @Override public final Set<String> sensitiveFields() { return sensitive; }
    @Override public final List<Map<String, String>> filters() { return filters; }
    @Override public final Map<String, String> filterColumns() { return filterColumns; }
    @Override public final Map<String, String> lookupColumns() { return lookupColumns; }
    @Override public Set<String> dateColumns() { return dates; }
}
