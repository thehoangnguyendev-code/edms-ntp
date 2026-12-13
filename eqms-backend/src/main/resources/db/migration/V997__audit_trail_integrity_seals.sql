-- Audit trail integrity seals (docs/PQC_READINESS_RESEARCH_2026_12_12.md, phase 3).
--
-- Once a day the backend hashes every audit trail row written since the previous seal into a Merkle root and signs the
-- result with a post-quantum signature (ML-DSA-65, FIPS 204), chained to the previous seal. This ADDS tamper evidence that
-- stays checkable for the whole retention period; it does not replace or change any existing audit record or signature.
--
-- Both tables are append-only (trigger below): a seal or a public key can never be changed or removed, so an attacker with
-- database access cannot quietly rewrite history and re-sign it without the private key, which is not in the database.

CREATE TABLE integrity_seal_keys (
    key_id      VARCHAR(64)  PRIMARY KEY,           -- hex SHA-256 of the encoded public key
    algorithm   VARCHAR(30)  NOT NULL,              -- e.g. ML-DSA-65
    public_key  BYTEA        NOT NULL,              -- X.509 SubjectPublicKeyInfo
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE integrity_seals (
    seq              BIGINT       PRIMARY KEY,      -- 1, 2, 3 ... without gaps
    period_start_us  BIGINT       NOT NULL,         -- audit_logs.created_at >= this (microseconds since the epoch; 0 for the first seal)
    period_end_us    BIGINT       NOT NULL,         -- audit_logs.created_at < this
    row_count        BIGINT       NOT NULL CHECK (row_count > 0),
    merkle_root      BYTEA        NOT NULL,         -- 32 bytes
    previous_hash    BYTEA        NOT NULL,         -- seal_hash of seq-1 (32 zero bytes for the first seal)
    seal_hash        BYTEA        NOT NULL,         -- SHA-256 of the signed message
    key_id           VARCHAR(64)  NOT NULL REFERENCES integrity_seal_keys (key_id),
    algorithm        VARCHAR(30)  NOT NULL,
    signature        BYTEA        NOT NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT integrity_seals_period_order CHECK (period_end_us > period_start_us),
    CONSTRAINT integrity_seals_root_len CHECK (octet_length(merkle_root) = 32 AND octet_length(previous_hash) = 32 AND octet_length(seal_hash) = 32)
);

CREATE OR REPLACE FUNCTION prevent_integrity_seal_mutation()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Integrity seals and their public keys are append-only and cannot be %. (table: %)', TG_OP, TG_TABLE_NAME
        USING ERRCODE = '0LPTR';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_integrity_seals_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON integrity_seals
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_integrity_seal_mutation();

CREATE TRIGGER trg_integrity_seal_keys_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON integrity_seal_keys
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_integrity_seal_mutation();

-- The seal reads audit_logs by insertion time and joins the field changes of each row.
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_id ON audit_logs (created_at, id);
CREATE INDEX IF NOT EXISTS idx_audit_log_changes_audit_log_id ON audit_log_changes (audit_log_id);
