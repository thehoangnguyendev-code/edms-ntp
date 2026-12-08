-- DEC-DOC-2026-12-06-01 (owner 2026-12-06): "online records" -- a living record (list, logbook page, one-time form) made from an Effective document and updated in OnlyOffice.
-- The Effective document is never changed; every update of a record is its own version: a working copy, submitted with reason, basis and signature, approved with a signature
-- by a person other than the editor. Earlier versions are kept.

-- How a document is used. No row = read only (every existing document).
CREATE TABLE IF NOT EXISTS online_record_settings (
    document_id      uuid PRIMARY KEY REFERENCES documents(id),
    mode             varchar(16) NOT NULL CHECK (mode IN ('NONE', 'SINGLE', 'PER_OBJECT', 'PER_USE')),
    approver_user_id uuid REFERENCES app_users(id),
    updated_by       uuid REFERENCES app_users(id),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS online_record_maintainers (
    document_id uuid NOT NULL REFERENCES documents(id),
    user_id     uuid NOT NULL REFERENCES app_users(id),
    PRIMARY KEY (document_id, user_id)
);

CREATE TABLE IF NOT EXISTS online_records (
    id          uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents(id),
    record_no   varchar(120) NOT NULL UNIQUE,
    name        varchar(255) NOT NULL,
    created_by  uuid NOT NULL REFERENCES app_users(id),
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_online_records_name ON online_records (document_id, lower(name));

CREATE TABLE IF NOT EXISTS online_record_versions (
    id                     uuid PRIMARY KEY,
    record_id              uuid NOT NULL REFERENCES online_records(id),
    version_no             int NOT NULL,
    status                 varchar(20) NOT NULL CHECK (status IN ('EDITING', 'PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED', 'DISCARDED')),
    -- the Effective revision of the document whose layout this version follows
    revision_id            uuid NOT NULL REFERENCES document_revisions(id),
    revision_number        varchar(40),
    file_name              varchar(255) NOT NULL,
    storage_provider       varchar(60),
    stored_path            varchar(1024) NOT NULL,
    sha256                 varchar(64) NOT NULL,
    base_sha256            varchar(64) NOT NULL,
    edit_key               varchar(80) NOT NULL,
    saved_at               timestamptz,
    edited_by              uuid NOT NULL REFERENCES app_users(id),
    created_at             timestamptz NOT NULL DEFAULT now(),
    reason                 varchar(1000),
    basis                  varchar(1000),
    submitted_at           timestamptz,
    submitted_signature_id uuid,
    decided_by             uuid REFERENCES app_users(id),
    decided_at             timestamptz,
    decision_signature_id  uuid,
    reject_reason          varchar(1000),
    discard_reason         varchar(1000),
    UNIQUE (record_id, version_no)
);
-- one open working version for a record
CREATE UNIQUE INDEX IF NOT EXISTS ux_online_record_versions_open ON online_record_versions (record_id) WHERE status IN ('EDITING', 'PENDING_APPROVAL');

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
VALUES
    (gen_random_uuid(), 'documents.online_record.view', 'View Online Records', 'Document Control', 'documents', 'document_control_access',
     'Opens Online Records and reads the approved version of every record.', 784, FALSE),
    (gen_random_uuid(), 'documents.online_record.manage', 'Manage Online Records', 'Document Control', 'documents', 'document_control_access',
     'Sets how a draft document is used (read only or online record), who updates and who approves, creates records, and sees working versions.', 785, TRUE)
ON CONFLICT (code) DO NOTHING;

-- Everybody who runs Document Control today gets both; to narrow or widen it is a per-profile decision in the Access Profiles screen.
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), psi.permission_set_id, c.id
  FROM permission_set_items psi
  JOIN permissions o ON o.id = psi.permission_id AND o.code = 'documents.workspace.manage'
  CROSS JOIN permissions c
 WHERE c.code IN ('documents.online_record.view', 'documents.online_record.manage')
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

INSERT INTO electronic_signature_meanings (id, code, display_name, action_name)
VALUES
    (gen_random_uuid(), 'ONLINE_RECORD_SUBMITTED', 'Online Record Update Submitted', 'Online Record Update Submitted'),
    (gen_random_uuid(), 'ONLINE_RECORD_APPROVED', 'Online Record Update Approved', 'Online Record Update Approved'),
    (gen_random_uuid(), 'ONLINE_RECORD_REJECTED', 'Online Record Update Rejected', 'Online Record Update Rejected')
ON CONFLICT (code) DO NOTHING;
