-- DEC-BACKUP-2026-12-05-02 (owner): who receives the backup alerts is a permission of its own, given in Security & Authorization, so a person can be told
-- without being able to change the monitoring settings or the report key. The backup permissions form one group, and each says what its holder is told.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit) VALUES
    (gen_random_uuid(), 'backup.alert.receive', 'Receive Backup Alerts', 'Backup & Restore', 'backup', 'backup',
     'Be told when a backup job, the WAL archive, the NAS2 copy, NAS space or the report key has a problem. View Backup & Restore is needed to open the alert.', 219, TRUE)
ON CONFLICT (code) DO NOTHING;

-- Nobody loses an alert: the sets that managed the monitoring (and were told until now) receive them.
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), i.permission_set_id, r.id
FROM permission_set_items i
JOIN permissions m ON m.id = i.permission_id AND m.code = 'backup.admin.manage'
JOIN permissions r ON r.code = 'backup.alert.receive'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

UPDATE permissions SET category = 'Backup & Restore', group_key = 'backup' WHERE code IN ('backup.module.view', 'backup.admin.manage');
UPDATE permissions SET description = 'Change the backup monitoring settings and the report key.' WHERE code = 'backup.admin.manage';
UPDATE permissions SET description = 'Record a restore from the report of the restore script. The holder is told when the restore rehearsal is due.' WHERE code = 'backup.rehearsal.record';
UPDATE permissions SET description = 'Approve or reject a restore record with an e-signature, never one''s own. The holder is told when a record waits.' WHERE code = 'backup.rehearsal.approve';
