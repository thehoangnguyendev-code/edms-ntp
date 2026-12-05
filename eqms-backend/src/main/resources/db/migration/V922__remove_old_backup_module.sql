-- DEC-BACKUP-2026-12-04-01 (BR-23): the former backup module (backup agent, control database, its screens, report and permissions) is removed.
-- Backups are made by the server; eQMS keeps only monitoring (V920).
--
-- What is NOT touched: audit_logs, electronic signatures, report runs and their files, sent notifications and e-mails, system announcements, object
-- numbers already given in the history. These are records and stay readable.
-- The rows removed here were exported before the change (change record of DEC-BACKUP-2026-12-04-01).

-- 1. The copy of the run summary of the control database, and the numbers of the old alerts.
drop table if exists backup_run_summary;
drop table if exists backup_run_summary_sync;
drop table if exists backup_alert_numbers;

delete from object_number_counters where kind = 'BACKUP_ALERT';
delete from object_number_formats where kind = 'BACKUP_ALERT';

-- 2. Permissions of the removed functions. Kept: backup.module.view, backup.rehearsal.record, backup.rehearsal.approve, backup.admin.manage.
--    (permission_set_items rows go with them: ON DELETE CASCADE.)
delete from sod_constraints
 where permission_code_a in ('backup.admin.policy.propose', 'backup.admin.policy.approve')
    or permission_code_b in ('backup.admin.policy.propose', 'backup.admin.policy.approve');

delete from permissions
 where code like 'backup.%'
   and code not in ('backup.module.view', 'backup.rehearsal.record', 'backup.rehearsal.approve', 'backup.admin.manage');

-- 3. Notification events that no sender raises any more (policies and templates go with them). Kept: backup.alert.
delete from notification_policies
 where (event_code like 'backup.%' and event_code <> 'backup.alert') or event_code = 'system.maintenance_scheduled';
delete from notification_event_definitions
 where (code like 'backup.%' and code <> 'backup.alert') or code = 'system.maintenance_scheduled';

-- 4. Report templates of the removed Report Type "Backup and Restore Runs" are retired (soft delete: their past runs stay).
update report_definitions set active = false, deleted_at = now(), updated_at = now()
 where source_code = 'BACKUP_RUNS' and deleted_at is null;
