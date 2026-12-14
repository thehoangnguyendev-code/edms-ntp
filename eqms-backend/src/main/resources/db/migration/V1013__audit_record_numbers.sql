-- AUDIT-NUMBER-2026-12-14 (owner): a person cites an audit record as AUD-000123, never by its internal identifier.
-- The number lives beside the record: audit rows are locked against UPDATE (V245) and no existing row is touched here.
-- A rolled back transaction leaves a number unused, so a gap in the numbers is not a removed record.

CREATE TABLE audit_log_numbers (
    audit_no BIGINT PRIMARY KEY,
    audit_log_id UUID NOT NULL UNIQUE
);

CREATE SEQUENCE audit_log_number_seq OWNED BY audit_log_numbers.audit_no;

-- No audit row may be written between numbering the existing ones and the trigger that numbers the new ones.
LOCK TABLE audit_logs IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO audit_log_numbers (audit_log_id, audit_no)
SELECT id, row_number() OVER (ORDER BY created_at, id) FROM audit_logs;

SELECT setval('audit_log_number_seq', coalesce(max(audit_no), 0) + 1, false) FROM audit_log_numbers;

CREATE FUNCTION eqms_number_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO audit_log_numbers (audit_log_id, audit_no) VALUES (NEW.id, nextval('audit_log_number_seq'));
    RETURN NEW;
END;
$$;

CREATE TRIGGER eqms_audit_log_number AFTER INSERT ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION eqms_number_audit_log();

CREATE TRIGGER trg_audit_log_numbers_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log_numbers
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_log_mutation();
