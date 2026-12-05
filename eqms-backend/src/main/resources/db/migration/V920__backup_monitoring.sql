-- Backup & Restore, monitoring only (DEC-BACKUP-2026-12-04-01, BR-21..24). The server's own jobs back up the database and the
-- MinIO folder to NAS1/NAS2 and send one report per run; EQMS keeps those reports, shows them, raises alerts and records restore
-- rehearsals and production restores with a QA decision (electronic signature). EQMS never starts a backup or a restore.
-- The old agent-based module stays until phase D removes it.

-- 1. The reports the jobs send. Append-only: a report is the record of what a job did; it is never changed or deleted.
CREATE TABLE backup_reports (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_number   varchar(40)  NOT NULL UNIQUE,
    -- the id the job gave the report (date-kind-random); a repeated send of the same report is accepted once
    source_report_id varchar(80) NOT NULL UNIQUE,
    kind            varchar(20)  NOT NULL CHECK (kind IN ('DB', 'FILES', 'REPLICATE', 'RESTORE')),
    status          varchar(30)  NOT NULL CHECK (status IN ('SUCCESS', 'WARNING', 'FAILED', 'PASSED', 'PASSED_WITH_EXCEPTIONS')),
    started_at      timestamptz,
    finished_at     timestamptz,
    location        varchar(300),
    size_bytes      bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
    file_count      bigint CHECK (file_count IS NULL OR file_count >= 0),
    checksum        varchar(128),
    message         varchar(1000),
    nas_free_bytes  bigint,
    nas_total_bytes bigint,
    host            varchar(120),
    details         jsonb        NOT NULL DEFAULT '{}'::jsonb,
    received_at     timestamptz  NOT NULL DEFAULT now(),
    received_from   varchar(64)  NOT NULL
);
CREATE INDEX idx_backup_reports_kind_started ON backup_reports (kind, started_at DESC);
CREATE INDEX idx_backup_reports_received ON backup_reports (received_at DESC);
CREATE INDEX idx_backup_reports_status ON backup_reports (status);

CREATE OR REPLACE FUNCTION backup_reports_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Backup reports are records of what a job did and cannot be changed or deleted (%).', TG_OP;
END;
$$;
CREATE TRIGGER trg_backup_reports_append_only BEFORE UPDATE OR DELETE ON backup_reports
    FOR EACH ROW EXECUTE FUNCTION backup_reports_append_only();
CREATE TRIGGER trg_backup_reports_no_truncate BEFORE TRUNCATE ON backup_reports
    FOR EACH STATEMENT EXECUTE FUNCTION backup_reports_append_only();

-- 2. Restore records: a rehearsal or a production restore, recorded from the report restore.sh sent, decided by QA.
-- The figures come from the report (never typed); the recorder adds what was done and why; another person decides with an
-- electronic signature. A decided record is never changed again, and no record is deleted.
CREATE TABLE restore_records (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    record_number      varchar(40)  NOT NULL UNIQUE,
    backup_report_id   uuid         NOT NULL UNIQUE REFERENCES backup_reports(id),
    mode               varchar(20)  NOT NULL CHECK (mode IN ('REHEARSAL', 'PRODUCTION')),
    result             varchar(30)  NOT NULL CHECK (result IN ('PASSED', 'PASSED_WITH_EXCEPTIONS', 'FAILED')),
    performed_at       timestamptz  NOT NULL,
    reason             varchar(1000) NOT NULL,
    notes              varchar(2000),
    status             varchar(20)  NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
    recorded_by        uuid         NOT NULL REFERENCES app_users(id),
    recorded_at        timestamptz  NOT NULL DEFAULT now(),
    decided_by         uuid         REFERENCES app_users(id),
    decided_at         timestamptz,
    decision_comment   varchar(1000),
    signature_id       varchar(80),
    version            integer      NOT NULL DEFAULT 0,
    CONSTRAINT restore_records_decision_complete CHECK (
        (status = 'PENDING_APPROVAL' AND decided_by IS NULL AND decided_at IS NULL)
        OR (status <> 'PENDING_APPROVAL' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)),
    -- the person who recorded may not decide (segregation of duties), checked here as well as in the service
    CONSTRAINT restore_records_other_decider CHECK (decided_by IS NULL OR decided_by <> recorded_by)
);
CREATE INDEX idx_restore_records_status ON restore_records (status);
CREATE INDEX idx_restore_records_performed ON restore_records (performed_at DESC);

CREATE OR REPLACE FUNCTION restore_records_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Restore records cannot be deleted.';
    END IF;
    IF OLD.status <> 'PENDING_APPROVAL' THEN
        RAISE EXCEPTION 'A decided restore record cannot be changed.';
    END IF;
    IF NEW.backup_report_id <> OLD.backup_report_id OR NEW.record_number <> OLD.record_number OR NEW.mode <> OLD.mode
       OR NEW.result <> OLD.result OR NEW.performed_at <> OLD.performed_at OR NEW.recorded_by <> OLD.recorded_by
       OR NEW.recorded_at <> OLD.recorded_at THEN
        RAISE EXCEPTION 'The facts of a restore record come from its report and cannot be changed.';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_restore_records_guard BEFORE UPDATE OR DELETE ON restore_records
    FOR EACH ROW EXECUTE FUNCTION restore_records_guard();

-- 3. Settings (one row). The report key is kept only as its SHA-256; the key itself is shown once when it is made.
CREATE TABLE backup_monitoring_settings (
    id                         smallint PRIMARY KEY CHECK (id = 1),
    rehearsal_interval_months  integer  NOT NULL DEFAULT 6 CHECK (rehearsal_interval_months BETWEEN 1 AND 36),
    nightly_deadline           time     NOT NULL DEFAULT '06:00',
    wal_max_age_minutes        integer  NOT NULL DEFAULT 30 CHECK (wal_max_age_minutes BETWEEN 10 AND 1440),
    replication_max_age_hours  integer  NOT NULL DEFAULT 24 CHECK (replication_max_age_hours BETWEEN 2 AND 168),
    nas_warning_percent        integer  NOT NULL DEFAULT 80 CHECK (nas_warning_percent BETWEEN 50 AND 99),
    nas_critical_percent       integer  NOT NULL DEFAULT 90 CHECK (nas_critical_percent BETWEEN 51 AND 99),
    allowed_sources            varchar(1000) NOT NULL DEFAULT '',
    report_key_hash            varchar(64),
    report_key_hint            varchar(8),
    report_key_created_at      timestamptz,
    report_key_created_by      uuid REFERENCES app_users(id),
    version                    integer  NOT NULL DEFAULT 0,
    updated_at                 timestamptz NOT NULL DEFAULT now(),
    updated_by                 uuid REFERENCES app_users(id),
    CONSTRAINT backup_monitoring_nas_levels CHECK (nas_warning_percent < nas_critical_percent)
);
INSERT INTO backup_monitoring_settings (id) VALUES (1);

-- 4. Alerts: one row per open condition, so each person who must act is told once when it starts (and once more when it gets
-- worse), and the overview can show what is open now.
CREATE TABLE backup_monitoring_alerts (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code         varchar(40)  NOT NULL,
    subject      varchar(120) NOT NULL DEFAULT '',
    severity     varchar(10)  NOT NULL CHECK (severity IN ('HIGH', 'MEDIUM')),
    detail       varchar(1000) NOT NULL,
    opened_at    timestamptz  NOT NULL DEFAULT now(),
    notified_at  timestamptz,
    cleared_at   timestamptz
);
-- at most one open alert per condition
CREATE UNIQUE INDEX uq_backup_monitoring_alerts_open ON backup_monitoring_alerts (code, subject) WHERE cleared_at IS NULL;
CREATE INDEX idx_backup_monitoring_alerts_opened ON backup_monitoring_alerts (opened_at DESC);

-- 5. Numbers (System Administration > Object Numbering)
INSERT INTO object_number_formats (kind, module_name, label, prefix, separator, include_year, digits) VALUES
    ('BACKUP_REPORT',  'Backup & Restore', 'Backup Report Number',  'BKR', '-', TRUE, 5),
    ('RESTORE_RECORD', 'Backup & Restore', 'Restore Record Number', 'RSR', '-', TRUE, 4)
ON CONFLICT (kind) DO NOTHING;

-- 6. Electronic signature meanings of the QA decision
INSERT INTO electronic_signature_meanings (id, code, display_name) VALUES
    (gen_random_uuid(), 'BACKUP_RESTORE_RECORD_APPROVE', 'Restore Record Approval'),
    (gen_random_uuid(), 'BACKUP_RESTORE_RECORD_REJECT', 'Restore Record Rejection')
ON CONFLICT (code) DO NOTHING;

-- 7. Permissions. backup.module.view (V485) opens the three screens. The 13 old backup.* permissions go in phase D.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit) VALUES
    (gen_random_uuid(), 'backup.rehearsal.record', 'Record Restore', 'Backup & Restore', 'backup', 'backup',
     'Record a restore rehearsal or a production restore from the report the restore script sent.', 216, TRUE),
    (gen_random_uuid(), 'backup.rehearsal.approve', 'Approve Restore Record', 'Backup & Restore', 'backup', 'backup',
     'Approve or reject a restore record with an electronic signature. Never the person who recorded it.', 217, TRUE),
    (gen_random_uuid(), 'backup.admin.manage', 'Manage Backup Monitoring', 'Backup & Restore Administration', 'backup', 'backup_admin',
     'Change the backup monitoring settings and the report key, and receive the backup alerts.', 218, TRUE)
ON CONFLICT (code) DO NOTHING;

-- System Administration records restores and manages the settings (the sets that hold backup.module.view today).
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), ps.id, p.id
FROM permission_sets ps
JOIN permissions p ON p.code IN ('backup.rehearsal.record', 'backup.admin.manage')
WHERE ps.code IN ('SYSTEM_ADMINISTRATION', 'ADMIN_NO_BYPASS_SET')
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

-- Quality decides on restore records; it needs the screens to do so.
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), ps.id, p.id
FROM permission_sets ps
JOIN permissions p ON p.code IN ('backup.rehearsal.approve', 'backup.module.view')
WHERE ps.code = 'ROLE_QUALITY'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;
