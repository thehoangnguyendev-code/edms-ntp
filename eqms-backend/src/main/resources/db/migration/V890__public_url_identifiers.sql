-- Public browser identifiers only. Domain UUIDs, foreign keys, capabilities,
-- lifecycle, e-signatures, audit and authorization remain unchanged.
CREATE TABLE public_url_identifiers (
    record_id UUID PRIMARY KEY,
    public_id VARCHAR(12) COLLATE "C" NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT public_url_identifier_format CHECK (public_id ~ '^[0-9A-Za-z]{12}$' AND public_id ~ '[0-9]')
);

-- gen_random_uuid is PostgreSQL's cryptographic UUID generator. Discard its
-- version/variant bytes and reject bytes >=248 to avoid modulo bias in Base62.
CREATE FUNCTION eqms_new_public_url_identifier() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    value text := '';
    bytes bytea;
    i integer;
    n integer;
BEGIN
    WHILE length(value) < 12 LOOP
        bytes := uuid_send(gen_random_uuid());
        FOR i IN 0..15 LOOP
            IF i IN (6, 8) THEN CONTINUE; END IF;
            n := get_byte(bytes, i);
            IF n < 248 THEN value := value || substr(alphabet, (n % 62) + 1, 1); END IF;
            EXIT WHEN length(value) = 12;
        END LOOP;
        -- Avoid ambiguity with ordinary alphabetic words in static routes.
        IF value !~ '[0-9]' THEN value := ''; END IF;
    END LOOP;
    RETURN value;
END;
$$;

CREATE FUNCTION eqms_ensure_public_url_identifier(id UUID) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
    result text;
BEGIN
    IF id IS NULL THEN RETURN NULL; END IF;
    SELECT public_id INTO result FROM public_url_identifiers WHERE record_id = id;
    IF FOUND THEN RETURN result; END IF;
    FOR attempt IN 1..32 LOOP
        BEGIN
            INSERT INTO public_url_identifiers(record_id, public_id)
            VALUES (id, eqms_new_public_url_identifier())
            ON CONFLICT (record_id) DO UPDATE SET record_id = EXCLUDED.record_id
            RETURNING public_id INTO result;
            RETURN result;
        EXCEPTION WHEN unique_violation THEN
            -- The public code collided; retry. Concurrent allocations for the
            -- same UUID converge through ON CONFLICT on the UUID primary key.
        END;
    END LOOP;
    RAISE EXCEPTION 'Could not allocate a unique public URL identifier';
END;
$$;

CREATE FUNCTION eqms_capture_public_url_identifier() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE value text;
BEGIN
    value := to_jsonb(NEW) ->> TG_ARGV[0];
    IF value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        PERFORM eqms_ensure_public_url_identifier(value::uuid);
    END IF;
    RETURN NEW;
END;
$$;

-- Register all current UUID (including UUID-shaped textual) primary keys,
-- rather than maintaining a partial list of modules. New tables must call this
-- function in their migration; a regression test checks registry coverage.
CREATE FUNCTION eqms_register_public_url_table(target regclass, key_column text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('CREATE TRIGGER eqms_public_url_identifier AFTER INSERT OR UPDATE OF %I ON %s FOR EACH ROW EXECUTE FUNCTION eqms_capture_public_url_identifier(%L)', key_column, target, key_column);
    EXECUTE format('SELECT eqms_ensure_public_url_identifier((%I)::text::uuid) FROM %s WHERE (%I)::text ~* %L', key_column, target, key_column,
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
END;
$$;

DO $$
DECLARE item record;
BEGIN
    FOR item IN
        SELECT c.oid::regclass AS target, a.attname AS key_column
        FROM pg_constraint pk
        JOIN pg_class c ON c.oid = pk.conrelid
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = pk.conkey[1]
        WHERE pk.contype = 'p' AND cardinality(pk.conkey) = 1
          AND ns.nspname = current_schema() AND c.relname <> 'public_url_identifiers'
          AND a.atttypid IN ('uuid'::regtype, 'text'::regtype, 'varchar'::regtype, 'bpchar'::regtype)
    LOOP
        PERFORM eqms_register_public_url_table(item.target, item.key_column);
    END LOOP;
END;
$$;

-- Mappings are deliberately retained after a source row is deleted: an old link
-- can never be reused for a different object. Resolution never authorizes access.
