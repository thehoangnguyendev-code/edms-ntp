-- A backup alert recipient may be an e-mail address with no eQMS account (decision DEC-BACKUP-2026-11-30-01). For such a recipient
-- "username" holds the address and "external" is true; it is told by e-mail only.
ALTER TABLE backup_alert_recipient ADD COLUMN external BOOLEAN NOT NULL DEFAULT FALSE;
