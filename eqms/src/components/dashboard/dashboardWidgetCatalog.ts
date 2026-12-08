/** Shared personal/role layout catalogue. IDs never grant access to widget data. */
export const DASHBOARD_WIDGETS: Array<[string, string, 'half' | 'full']> = [
  // the three cards that lead the dashboard (DEC-DASH-2026-12-03-02)
  ['overview-my-figures', 'My figures', 'full'],
  ['overview-my-work', 'Work waiting for me', 'half'],
  ['overview-attention', 'Needs attention', 'half'],
  ['current-time', 'Current time', 'half'],
  ['month-calendar', 'Calendar', 'half'],
  ['active-sessions', 'Active sessions', 'half'],
  ['users-by-status', 'Users by status', 'half'],
  ['compliance-queues', 'Compliance queues', 'half'],
  ['system-runtime', 'System runtime', 'half'],
  ['locked-accounts', 'Locked accounts', 'half'],
  ['electronic-signatures', 'E-signatures (30 days)', 'half'],
  ['workflow-pipeline', 'Workflow pipeline', 'half'],
  ['my-documents', 'My documents', 'half'],
  ['effective-by-type', 'Effective documents by type', 'half'],
  ['audit-activity', 'Audit activity', 'half'],
  ['documents-by-status', 'Documents by status', 'half'],
  ['notifications-recent', 'Recent notifications', 'full'],
  ['reports-recent-runs', 'Recent report runs', 'full'],
  ['reports-failed-runs', 'Failed report runs', 'half'],
  ['audit-recent-events', 'Recent audit events', 'full'],
  ['notifications-delivery-failures', 'Failed notification deliveries', 'half'],
  ['training-my-task-list', 'My trainings to do', 'full'],
  ['training-my-approval-list', 'Training signatures asked of me (list)', 'full'],
  ['training-my-records', 'My recent training records', 'full'],
  ['training-activities-in-progress', 'Training activities in progress', 'half'],
  ['training-activities-overdue', 'Overdue training activities', 'half'],
  ['training-activities-awaiting-qa', 'Trainings awaiting QA confirmation', 'half'],
  // the module cards counted by the server (DashboardInsightService, DASH-INSIGHTS-2026-12-03)
  ['doc-review-due', 'Periodic review due', 'half'],
  ['doc-my-review-due', 'My documents due for periodic review', 'half'],
  ['doc-stuck-revisions', 'Stuck revisions', 'half'],
  ['doc-cycle-time', 'Time to effective', 'full'],
  ['doc-new-effective', 'Newly effective documents', 'half'],
  ['doc-controlled-copies', 'Controlled copies', 'half'],
  ['doc-uncontrolled-copies', 'Uncontrolled copies handed out', 'full'],
  ['doc-publishing-failures', 'Failed publishing jobs', 'half'],
  ['training-compliance', 'Training compliance', 'half'],
  ['training-gaps', 'Training gaps', 'half'],
  ['training-sessions-upcoming', 'Training sessions in the next 7 days', 'half'],
  ['training-absent-makeup', 'Absent, waiting for a make-up', 'half'],
  ['training-failed-retraining', 'Failed, waiting for retraining', 'half'],
  ['training-self-reading', 'Self-reading progress', 'half'],
  ['training-pending-approval', 'Trainings pending approval', 'half'],
  ['training-matrix-gaps', 'Training matrix gaps', 'half'],
  ['training-certificates-expiring', 'Certificates expiring', 'half'],
  ['report-schedules-upcoming', 'Scheduled reports in the next 7 days', 'half'],
  ['report-templates-pending-approval', 'Report templates pending approval', 'half'],
  ['audit-by-module', 'Audit events by module', 'half'],
  ['audit-reviews-open', 'Open audit trail reviews', 'half'],
  ['audit-configuration-changes', 'Configuration and access changes', 'full'],
  ['security-mfa-not-enabled', 'Accounts without 2FA', 'half'],
  ['security-temporary-access-expiring', 'Time-limited access ending', 'half'],
  ['security-sod-violations', 'Segregation of duties violations', 'half'],
  ['security-inactive-accounts', 'Accounts not used for 90 days', 'half'],
  ['security-no-access-profile', 'Accounts without an Access Profile', 'half'],
  ['security-failed-logins-daily', 'Failed sign-ins per day', 'full'],
  ['system-storage-usage', 'File storage used', 'half'],
  ['system-integrations', 'Connected services', 'half'],
  ['system-notification-queue', 'Notification sending', 'half'],
  ['knowledge-share-links', 'Knowledge share links', 'half'],
];

/** Cards that start in the widget library, not on the dashboard, for a person who has no saved layout. */
export const LIBRARY_ONLY_WIDGETS: ReadonlySet<string> = new Set([
  'active-sessions', 'users-by-status', 'compliance-queues', 'system-runtime', 'locked-accounts', 'electronic-signatures', 'audit-activity', 'documents-by-status',
  'notifications-recent', 'reports-recent-runs', 'reports-failed-runs', 'audit-recent-events',
  'notifications-delivery-failures', 'training-my-task-list', 'training-my-approval-list', 'training-my-records', 'training-activities-in-progress', 'training-activities-overdue', 'training-activities-awaiting-qa',
  'doc-review-due', 'doc-my-review-due', 'doc-stuck-revisions', 'doc-cycle-time', 'doc-new-effective', 'doc-controlled-copies', 'doc-uncontrolled-copies', 'doc-publishing-failures', 'training-compliance', 'training-gaps', 'training-sessions-upcoming', 'training-absent-makeup', 'training-failed-retraining', 'training-self-reading', 'training-pending-approval', 'training-matrix-gaps', 'training-certificates-expiring', 'report-schedules-upcoming', 'report-templates-pending-approval', 'audit-by-module', 'audit-reviews-open', 'audit-configuration-changes', 'security-mfa-not-enabled', 'security-temporary-access-expiring', 'security-sod-violations', 'security-inactive-accounts', 'security-no-access-profile', 'security-failed-logins-daily', 'system-storage-usage', 'system-integrations', 'system-notification-queue', 'knowledge-share-links',
]);

/**
 * Cards that watch the system as a whole: marked "Admin Only" in the widget library. The label grants nothing; each card is offered, and its figures served,
 * only to a holder of its own permission.
 */
export const ADMIN_ONLY_WIDGETS: ReadonlySet<string> = new Set([
  'active-sessions', 'users-by-status', 'compliance-queues', 'system-runtime', 'locked-accounts', 'electronic-signatures', 'audit-activity', 'documents-by-status',
  'audit-recent-events', 'audit-by-module', 'audit-reviews-open', 'audit-configuration-changes',
  'security-mfa-not-enabled', 'security-temporary-access-expiring', 'security-sod-violations', 'security-inactive-accounts', 'security-no-access-profile', 'security-failed-logins-daily',
  'system-storage-usage', 'system-integrations', 'system-notification-queue', 'notifications-delivery-failures', 'doc-publishing-failures', 'knowledge-share-links',
]);

/** The modules a card belongs to, named as their menus are; the widget library lists a card under its module. */
export const WIDGET_MODULES = ['Document Control', 'Training Management', 'Reports', 'Audit Trail', 'Security & Authorization', 'Application Settings', 'System Administration', 'Notifications', 'Self-Service'] as const;
export type WidgetModule = (typeof WIDGET_MODULES)[number];

/** What a card is, for the widget library. A card missing here is listed under Document Control without a description rather than hidden. */
export const DASHBOARD_WIDGET_INFO: Record<string, { module: WidgetModule; description: string }> = {
  'overview-my-figures': { module: 'Self-Service', description: 'Your own figures: work, documents due for review, trainings and signatures.' },
  'overview-my-work': { module: 'Self-Service', description: 'Your trainings and reviews or approvals, the most urgent first.' },
  'overview-attention': { module: 'Self-Service', description: 'What needs acting on or watching in the modules you may open.' },
  'current-time': { module: 'Self-Service', description: 'The date and time now, in the time zone of the site.' },
  'month-calendar': { module: 'Self-Service', description: 'The current month with today marked.' },
  'active-sessions': { module: 'Security & Authorization', description: 'People signed in right now.' },
  'users-by-status': { module: 'Security & Authorization', description: 'Accounts by status: active, inactive, pending, suspended, terminated.' },
  'compliance-queues': { module: 'Security & Authorization', description: 'Open access reviews, audit trail reviews and controlled copy discrepancies, together.' },
  'system-runtime': { module: 'System Administration', description: 'Server and database facts, and memory use.' },
  'locked-accounts': { module: 'Security & Authorization', description: 'Accounts that are locked.' },
  'electronic-signatures': { module: 'Security & Authorization', description: 'Electronic signatures of the last 30 days.' },
  'workflow-pipeline': { module: 'Document Control', description: 'Revisions in review, approval and training.' },
  'my-documents': { module: 'Document Control', description: 'Documents you own or work on.' },
  'effective-by-type': { module: 'Document Control', description: 'Effective documents by document type.' },
  'audit-activity': { module: 'Audit Trail', description: 'Audit events per day, last 30 days.' },
  'documents-by-status': { module: 'Document Control', description: 'Documents by status.' },
  'notifications-recent': { module: 'Notifications', description: 'Your five newest notifications; open one to go to its page.' },
  'reports-recent-runs': { module: 'Reports', description: 'The newest report runs and how each ended.' },
  'reports-failed-runs': { module: 'Reports', description: 'Report runs that failed, in total.' },
  'audit-recent-events': { module: 'Audit Trail', description: 'The newest events written to the audit trail, across the system.' },
  'notifications-delivery-failures': { module: 'Notifications', description: 'Notifications the system could not deliver (for those who manage the notification policy).' },
  'training-my-task-list': { module: 'Training Management', description: 'Your trainings that are waiting, with the day they are due; open the list to do them.' },
  'training-my-approval-list': { module: 'Training Management', description: 'What you are asked to sign in Training Management, newest first.' },
  'training-my-records': { module: 'Training Management', description: 'The trainings you completed most recently and how each ended.' },
  'training-activities-in-progress': { module: 'Training Management', description: 'Training activities that have started and are not finished.' },
  'training-activities-overdue': { module: 'Training Management', description: 'Training activities past their due date.' },
  'training-activities-awaiting-qa': { module: 'Training Management', description: 'Training activities waiting for QA to confirm them.' },
  'doc-review-due': { module: 'Document Control', description: 'Effective documents whose periodic review is overdue or falls due within 90 days.' },
  'doc-my-review-due': { module: 'Document Control', description: 'Your own effective documents whose periodic review is overdue or falls due within 90 days.' },
  'doc-stuck-revisions': { module: 'Document Control', description: 'Revisions that have stayed 14 days or more in review, approval, training or publishing.' },
  'doc-cycle-time': { module: 'Document Control', description: 'Average days from opening a revision to its effective date, per month, last 6 months.' },
  'doc-new-effective': { module: 'Document Control', description: 'Documents that became effective in the last 30 days, and revisions that will become effective later.' },
  'doc-controlled-copies': { module: 'Document Control', description: 'Controlled copies in use, those expiring within 30 days, and those ready for distribution.' },
  'doc-uncontrolled-copies': { module: 'Document Control', description: 'Uncontrolled copies distributed per month, last 6 months.' },
  'doc-publishing-failures': { module: 'Document Control', description: 'Publishing jobs that failed in the last 30 days (for administrators).' },
  'training-compliance': { module: 'Training Management', description: 'Share of the required trainings done in your department, and the positions that lag most.' },
  'training-gaps': { module: 'Training Management', description: 'Trainings still owed in your department: to redo after a new revision, never done, yearly due.' },
  'training-sessions-upcoming': { module: 'Training Management', description: 'Planned sessions of the next 7 days, with their place and number of people.' },
  'training-absent-makeup': { module: 'Training Management', description: 'People marked absent who have not attended the same training since.' },
  'training-failed-retraining': { module: 'Training Management', description: 'People who failed the assessment and have not passed the same training since.' },
  'training-self-reading': { module: 'Training Management', description: 'Self-reading not read yet, past the due date, and confirmed, in the running activities.' },
  'training-pending-approval': { module: 'Training Management', description: 'Training activities waiting for approval, and how many wait for you.' },
  'training-matrix-gaps': { module: 'Training Management', description: 'People without a training position, new employees with gaps, and a missing effective matrix.' },
  'training-certificates-expiring': { module: 'Training Management', description: 'Certificates of active people that expire within 60 days or have expired.' },
  'report-schedules-upcoming': { module: 'Reports', description: 'The next runs of the schedules you may see, and the paused or suspended ones.' },
  'report-templates-pending-approval': { module: 'Reports', description: 'Report templates and template revisions waiting for an approval you may give.' },
  'audit-by-module': { module: 'Audit Trail', description: 'Events written to the audit trail in the last 30 days, by module.' },
  'audit-reviews-open': { module: 'Audit Trail', description: 'Audit trail reviews in progress, and how long ago the last reviewed period ended.' },
  'audit-configuration-changes': { module: 'Audit Trail', description: 'The newest changes to settings, security and access, and how many there were in 30 days.' },
  'security-mfa-not-enabled': { module: 'Security & Authorization', description: 'Active accounts that have not turned two-factor authentication on.' },
  'security-temporary-access-expiring': { module: 'Security & Authorization', description: 'Time-limited access that ends within 7 days.' },
  'security-sod-violations': { module: 'Security & Authorization', description: 'The result of the newest Segregation of Duties scan.' },
  'security-inactive-accounts': { module: 'Security & Authorization', description: 'Active accounts not signed in for 90 days or more, or never.' },
  'security-no-access-profile': { module: 'Security & Authorization', description: 'Active accounts that hold no Access Profile.' },
  'security-failed-logins-daily': { module: 'Security & Authorization', description: 'Failed sign-in attempts per day, last 30 days.' },
  'system-storage-usage': { module: 'System Administration', description: 'The newest measurement of the file store, by area.' },
  'system-integrations': { module: 'System Administration', description: 'Whether each service the application depends on answers now.' },
  'system-notification-queue': { module: 'System Administration', description: 'Notifications still to be sent, and e-mails that failed in the last 30 days.' },
  'knowledge-share-links': { module: 'Self-Service', description: 'Knowledge share links that work now, those ending within 7 days, and who opened one.' },
};

const legacyGroups: Record<string, readonly string[]> = {
  'admin-kpis': ['admin-total-users', 'admin-total-documents', 'admin-revisions-in-flight', 'admin-audit-events'],
  'user-kpis': ['user-pending-actions', 'user-pending-review', 'user-pending-approval', 'user-effective-documents', 'user-pending-training'],
  'system-monitoring': ['system-uptime', 'database-connections', 'active-sessions', 'failed-logins', 'users-by-status', 'compliance-queues', 'system-runtime', 'locked-accounts', 'electronic-signatures'],
};

/** Expand legacy groups without overwriting a user's explicit child settings. No DB data is discarded. */
export function expandDashboardWidgets<T extends { id: string }>(items: T[]): T[] {
  const explicit = new Set(items.map(item => item.id));
  return items.flatMap(item => legacyGroups[item.id]
    ? legacyGroups[item.id].filter(id => !explicit.has(id)).map(id => ({ ...item, id, width: 'half' }))
    : [item]);
}
