package com.eqms.util;

import java.util.List;

/**
 * The address a person sees for a page follows the menu (top menu / group / function); the routes of the application keep their internal paths.
 * Same pairs as the web application (eqms/src/app/navigation/publicPaths.ts, checked by PublicPathsTest): a pair matches a whole segment prefix,
 * or only the exact path when marked exact; the longest match wins. Used for the links written into e-mails, so a mail shows the address the
 * browser will show. An internal path still opens in the browser (it is shown with the public one), so links already sent keep working.
 */
public final class PublicPaths {
    private PublicPaths() {
    }

    record Alias(String internal, String publicPath, boolean exact) {
    }

    static final List<Alias> ALIASES = List.of(
            new Alias("/dashboard", "/self-service/dashboard", true),
            new Alias("/documents/knowledge/explorer", "/self-service/knowledge-base", true),
            new Alias("/documents/knowledge", "/self-service/knowledge-base", false),
            new Alias("/documents/owned", "/document-control/documents/owned-by-me", false),
            new Alias("/documents/all", "/document-control/documents/all", false),
            new Alias("/documents/revisions/owned", "/document-control/revisions/owned-by-me", false),
            new Alias("/documents/revisions", "/document-control/revisions", false),
            new Alias("/documents/controlled-copies", "/document-control/controlled-copies", false),
            new Alias("/documents/controlled-copy", "/document-control/controlled-copy", false),
            new Alias("/documents/uncontrolled-copies", "/document-control/uncontrolled-copies", false),
            new Alias("/documents/records", "/document-control/records", false),
            new Alias("/documents/workflow", "/document-control/workflow", false),
            new Alias("/documents/templates", "/document-control/templates", false),
            new Alias("/documents/administration", "/system-administration/document-administration", false),
            new Alias("/documents", "/document-control/documents", false),
            new Alias("/training-management/document-impact-assessment", "/training-management/training-programme/document-impact-assessment", false),
            new Alias("/training-management/matrix", "/training-management/training-programme/matrix", false),
            new Alias("/training-management/requirements", "/training-management/training-programme/requirements", false),
            new Alias("/training-management/activities", "/training-management/training-programme/activities", false),
            new Alias("/training-management/tests-library", "/training-management/training-programme/tests-library", false),
            new Alias("/training-management/job-assignments", "/training-management/personnel-qualification/job-assignments", false),
            new Alias("/training-management/personnel-reviews", "/training-management/personnel-qualification/training-reviews", false),
            new Alias("/training-management/specimen-signatures", "/training-management/personnel-qualification/specimen-signatures", false),
            new Alias("/training-management/records", "/training-management/records-compliance/training-records", false),
            new Alias("/training-management/compliance", "/training-management/records-compliance/training-compliance", false),
            new Alias("/training-management/number-allocation-log", "/training-management/records-compliance/number-allocation-log", false),
            new Alias("/training-management/record-exports", "/training-management/records-compliance/record-exports", false),
            new Alias("/training-management/legacy-evidence", "/training-management/records-compliance/legacy-evidence", false),
            new Alias("/report/templates", "/reports/library", false),
            new Alias("/report/history", "/reports/run-history", false),
            new Alias("/report/template-management", "/reports/template-management/templates", false),
            new Alias("/report/template-revisions", "/reports/template-management/revisions", false),
            new Alias("/report", "/reports", false),
            new Alias("/audit-trail", "/audit-trail/all-records", true),
            new Alias("/audit-trail/reviews", "/audit-trail/periodic-review", false),
            new Alias("/backup-restore/backups/schedules", "/backup-restore/backup/schedules", false),
            new Alias("/backup-restore/backups", "/backup-restore/backup/history", false),
            new Alias("/backup-restore/production-restores", "/backup-restore/restore", false),
            new Alias("/settings/users/time-limited", "/security-authorization/user-administration/time-limited-users", false),
            new Alias("/settings/users/logged-in", "/security-authorization/user-administration/logged-in-users", false),
            new Alias("/settings/users/access-explorer", "/security-authorization/user-administration/access-explorer", false),
            new Alias("/settings/users", "/security-authorization/user-administration/users", false),
            new Alias("/security/lifecycle-policies", "/security-authorization/workflow-authorization", false),
            new Alias("/security/permission-sets", "/security-authorization/advanced/shared-permission-sets", false),
            new Alias("/security/sod", "/security-authorization/advanced/segregation-of-duties", false),
            new Alias("/security/authorization-diagnostics", "/security-authorization/advanced/engine-diagnostics", false),
            new Alias("/security", "/security-authorization", false),
            new Alias("/settings/dictionaries", "/application-settings/dictionaries", false),
            new Alias("/settings/education", "/application-settings/education", false),
            new Alias("/settings/announcements", "/application-settings/system-announcements", false),
            new Alias("/settings/configuration", "/system-administration/configuration", false),
            new Alias("/settings/electronic-signature", "/system-administration/e-sign-config", false),
            new Alias("/settings/object-numbering", "/system-administration/object-numbering", false),
            new Alias("/settings/notifications", "/system-administration/notifications-administration", false),
            new Alias("/settings/administration/training", "/system-administration/training-administration", false),
            new Alias("/settings/report-properties", "/system-administration/report-administration/properties", false),
            new Alias("/settings/report-appearance", "/system-administration/report-administration/appearance", false),
            new Alias("/settings/report-types", "/system-administration/report-administration/types", false),
            new Alias("/settings/report-name-formats", "/system-administration/report-administration/name-formats", false),
            new Alias("/settings/administration/backup", "/system-administration/backup-administration", false),
            new Alias("/settings/system-info", "/system-information", true)
    );

    private static boolean matches(String path, String prefix, boolean exact) {
        return exact ? path.equals(prefix) : path.equals(prefix) || path.startsWith(prefix + "/");
    }

    /** The public form of an internal path; the query and the fragment are kept as they are. Anything not starting with "/" (or starting with "//") is returned unchanged. */
    public static String toPublic(String address) {
        if (address == null || !address.startsWith("/") || address.startsWith("//")) return address;
        int cut = address.length();
        int query = address.indexOf('?');
        int hash = address.indexOf('#');
        if (query >= 0) cut = query;
        if (hash >= 0 && hash < cut) cut = hash;
        String path = address.substring(0, cut);
        Alias best = null;
        for (Alias alias : ALIASES) {
            if (matches(path, alias.internal(), alias.exact()) && (best == null || alias.internal().length() > best.internal().length())) best = alias;
        }
        return best == null ? address : best.publicPath() + path.substring(best.internal().length()) + address.substring(cut);
    }
}
