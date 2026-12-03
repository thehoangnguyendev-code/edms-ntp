/**
 * The address shown in the browser follows the menu (top menu / group / function), while the routes of the app keep their
 * internal paths. Each pair is [internal, public]; a pair matches a whole segment prefix (so "/security/sod" never matches
 * "/security/sod-violation-review"), or only the exact path when marked exact. The longest match wins in both directions.
 * An old address (in a bookmark or an e-mail sent before) is still an internal path: it opens, and the address bar then shows the new one.
 */
type PathAlias = readonly [internal: string, publicPath: string, exact?: "exact"];

export const PATH_ALIASES: readonly PathAlias[] = [
  // Self-Service
  ["/dashboard", "/self-service/dashboard", "exact"],
  ["/documents/knowledge/explorer", "/self-service/knowledge-base", "exact"],
  ["/documents/knowledge", "/self-service/knowledge-base"],
  // Document Control
  ["/documents/owned", "/document-control/documents/owned-by-me"],
  ["/documents/all", "/document-control/documents/all"],
  ["/documents/revisions/owned", "/document-control/revisions/owned-by-me"],
  ["/documents/revisions", "/document-control/revisions"],
  ["/documents/controlled-copies", "/document-control/controlled-copies"],
  ["/documents/controlled-copy", "/document-control/controlled-copy"],
  ["/documents/uncontrolled-copies", "/document-control/uncontrolled-copies"],
  ["/documents/records", "/document-control/records"],
  ["/documents/workflow", "/document-control/workflow"],
  ["/documents/templates", "/document-control/templates"],
  ["/documents/administration", "/system-administration/document-administration"],
  ["/documents", "/document-control/documents"],
  // Training Management
  ["/training-management/document-impact-assessment", "/training-management/training-programme/document-impact-assessment"],
  ["/training-management/matrix", "/training-management/training-programme/matrix"],
  ["/training-management/requirements", "/training-management/training-programme/requirements"],
  ["/training-management/activities", "/training-management/training-programme/activities"],
  ["/training-management/tests-library", "/training-management/training-programme/tests-library"],
  ["/training-management/job-assignments", "/training-management/personnel-qualification/job-assignments"],
  ["/training-management/personnel-reviews", "/training-management/personnel-qualification/training-reviews"],
  ["/training-management/specimen-signatures", "/training-management/personnel-qualification/specimen-signatures"],
  ["/training-management/records", "/training-management/records-compliance/training-records"],
  ["/training-management/compliance", "/training-management/records-compliance/training-compliance"],
  ["/training-management/number-allocation-log", "/training-management/records-compliance/number-allocation-log"],
  ["/training-management/record-exports", "/training-management/records-compliance/record-exports"],
  ["/training-management/legacy-evidence", "/training-management/records-compliance/legacy-evidence"],
  // Reports
  ["/report/templates", "/reports/library"],
  ["/report/history", "/reports/run-history"],
  ["/report/template-management", "/reports/template-management/templates"],
  ["/report/template-revisions", "/reports/template-management/revisions"],
  ["/report", "/reports"],
  // Audit Trail
  ["/audit-trail", "/audit-trail/all-records", "exact"],
  ["/audit-trail/reviews", "/audit-trail/periodic-review"],
  // Backup & Restore
  ["/backup-restore/backups/schedules", "/backup-restore/backup/schedules"],
  ["/backup-restore/backups", "/backup-restore/backup/history"],
  ["/backup-restore/production-restores", "/backup-restore/restore"],
  // Security & Authorization
  ["/settings/users/time-limited", "/security-authorization/user-administration/time-limited-users"],
  ["/settings/users/logged-in", "/security-authorization/user-administration/logged-in-users"],
  ["/settings/users/access-explorer", "/security-authorization/user-administration/access-explorer"],
  ["/settings/users", "/security-authorization/user-administration/users"],
  ["/security/lifecycle-policies", "/security-authorization/workflow-authorization"],
  ["/security/permission-sets", "/security-authorization/advanced/shared-permission-sets"],
  ["/security/sod", "/security-authorization/advanced/segregation-of-duties"],
  ["/security/authorization-diagnostics", "/security-authorization/advanced/engine-diagnostics"],
  ["/security", "/security-authorization"],
  // Application Settings
  ["/settings/dictionaries", "/application-settings/dictionaries"],
  ["/settings/education", "/application-settings/education"],
  ["/settings/announcements", "/application-settings/system-announcements"],
  // System Administration
  ["/settings/configuration", "/system-administration/configuration"],
  ["/settings/electronic-signature", "/system-administration/e-sign-config"],
  ["/settings/object-numbering", "/system-administration/object-numbering"],
  ["/settings/notifications", "/system-administration/notifications-administration"],
  ["/settings/administration/training", "/system-administration/training-administration"],
  ["/settings/report-properties", "/system-administration/report-administration/properties"],
  ["/settings/report-appearance", "/system-administration/report-administration/appearance"],
  ["/settings/report-types", "/system-administration/report-administration/types"],
  ["/settings/report-name-formats", "/system-administration/report-administration/name-formats"],
  ["/settings/administration/backup", "/system-administration/backup-administration"],
  ["/settings/system-info", "/system-information", "exact"],
];

const matches = (path: string, prefix: string, exact: boolean) =>
  exact ? path === prefix : path === prefix || path.startsWith(prefix + "/");

function convert(path: string, from: 0 | 1): string {
  const to = from === 0 ? 1 : 0;
  let best: PathAlias | undefined;
  for (const alias of PATH_ALIASES) {
    if (matches(path, alias[from], alias[2] === "exact") && (!best || alias[from].length > best[from].length)) best = alias;
  }
  return best ? best[to] + path.slice(best[from].length) : path;
}

/** The address the browser shows for an internal path. */
export const toPublicPath = (path: string) => convert(path, 0);
/** The internal path of an address typed, bookmarked or linked; an old (internal) address comes back unchanged. */
export const toInternalPath = (path: string) => convert(path, 1);
