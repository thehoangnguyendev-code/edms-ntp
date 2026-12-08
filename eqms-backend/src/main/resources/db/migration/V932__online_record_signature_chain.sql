-- DEC-DOC-2026-12-06-06: the signature chain of an online record.
-- The person who sets the record up puts boxes ({{SIGN:n}}) into the Word file, names who signs each box and in which order, and activates the chain.
-- Every update is then signed in turn; each signature is written into the file itself, in the box.

ALTER TABLE online_records ADD COLUMN IF NOT EXISTS chain_status varchar(10) NOT NULL DEFAULT 'NONE';
ALTER TABLE online_records DROP CONSTRAINT IF EXISTS ck_online_records_chain_status;
ALTER TABLE online_records ADD CONSTRAINT ck_online_records_chain_status CHECK (chain_status IN ('NONE', 'SETUP', 'ACTIVE'));

-- a version is an update of the content, or the file in which the setup person puts the boxes
ALTER TABLE online_record_versions ADD COLUMN IF NOT EXISTS kind varchar(10) NOT NULL DEFAULT 'UPDATE';
ALTER TABLE online_record_versions DROP CONSTRAINT IF EXISTS ck_online_record_versions_kind;
ALTER TABLE online_record_versions ADD CONSTRAINT ck_online_record_versions_kind CHECK (kind IN ('UPDATE', 'SETUP'));

CREATE TABLE IF NOT EXISTS online_record_chain_steps (
    id         uuid PRIMARY KEY,
    record_id  uuid NOT NULL REFERENCES online_records(id),
    step_no    int NOT NULL CHECK (step_no BETWEEN 1 AND 20),
    order_no   int NOT NULL CHECK (order_no BETWEEN 1 AND 20),
    label      varchar(120) NOT NULL,
    updater    boolean NOT NULL DEFAULT FALSE,
    user_id    uuid REFERENCES app_users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (record_id, step_no),
    UNIQUE (record_id, order_no),
    -- the step of the person who updates has no fixed name; every other step has one
    CHECK ((updater AND user_id IS NULL) OR (NOT updater AND user_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS online_record_version_signatures (
    id           uuid PRIMARY KEY,
    version_id   uuid NOT NULL REFERENCES online_record_versions(id),
    step_no      int NOT NULL,
    order_no     int NOT NULL,
    label        varchar(120) NOT NULL,
    user_id      uuid NOT NULL REFERENCES app_users(id),
    signed_at    timestamptz NOT NULL DEFAULT now(),
    signature_id uuid,
    UNIQUE (version_id, step_no)
);

INSERT INTO electronic_signature_meanings (id, code, display_name, action_name)
VALUES
    (gen_random_uuid(), 'ONLINE_RECORD_CHAIN_ACTIVATED', 'Online Record Signature Chain Activated', 'Online Record Signature Chain Activated'),
    (gen_random_uuid(), 'ONLINE_RECORD_SIGNED', 'Online Record Update Signed', 'Online Record Update Signed'),
    (gen_random_uuid(), 'ONLINE_RECORD_SIGNER_REPLACED', 'Online Record Signer Replaced', 'Online Record Signer Replaced')
ON CONFLICT (code) DO NOTHING;

-- V890/V930: a table with a UUID primary key registers a public browser identifier (no UUID shows in an address)
SELECT eqms_register_public_url_table('online_record_chain_steps', 'id');
SELECT eqms_register_public_url_table('online_record_version_signatures', 'id');
