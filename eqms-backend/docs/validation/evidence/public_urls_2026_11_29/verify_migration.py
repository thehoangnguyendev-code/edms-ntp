"""Run V890 against a throwaway copy of the current database schema (no user rows).
Requires local eqms-postgres; creates/drops only a uniquely named test database.
No credentials, source records or application container changes are made.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import re
import subprocess
import uuid

ROOT = Path(__file__).resolve().parents[4]
DATABASE = "eqms_pubid_validation_" + str(os.getpid())
assert re.fullmatch(r"eqms_pubid_validation_[0-9]+", DATABASE)

def execute(sql, database=DATABASE):
    command = ["docker", "exec", "-i", "eqms-postgres", "sh", "-c",
        'exec psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1"', "psql", database]
    result = subprocess.run(command, input=sql, text=True, capture_output=True, encoding="utf-8")
    if result.returncode: raise RuntimeError(result.stderr[-3500:])
    return result.stdout.strip()

# A name owned by this process only. Never drop or modify the source DB.
execute('CREATE DATABASE "' + DATABASE + '";', "postgres")
passed = []
try:
    schema = subprocess.run(["docker", "exec", "eqms-postgres", "sh", "-c",
        'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --schema-only --no-owner --no-privileges'], capture_output=True, text=True, encoding="utf-8", check=True).stdout
    execute(schema)
    # The source may already have V890. Remove only this feature from the
    # disposable schema clone, so backfill is still tested from the pre-feature state.
    execute("""
        DROP FUNCTION IF EXISTS eqms_capture_public_url_identifier() CASCADE;
        DROP FUNCTION IF EXISTS eqms_register_public_url_table(regclass,text);
        DROP FUNCTION IF EXISTS eqms_ensure_public_url_identifier(uuid);
        DROP FUNCTION IF EXISTS eqms_new_public_url_identifier();
        DROP TABLE IF EXISTS public_url_identifiers;
    """)
    execute("""
        CREATE TABLE url_test_documents(id uuid primary key, name text);
        CREATE TABLE url_test_legacy(id text primary key);
        CREATE TABLE url_test_numeric(id bigint primary key);
        INSERT INTO url_test_documents VALUES ('11111111-1111-4111-8111-111111111111', 'unchanged');
        INSERT INTO url_test_legacy VALUES ('22222222-2222-4222-8222-222222222222'), ('SOP.10411');
        INSERT INTO url_test_numeric VALUES (1);
    """)
    execute("BEGIN;\n" + (ROOT / "src/main/resources/db/migration/V890__public_url_identifiers.sql").read_text(encoding="utf-8") + "\nCOMMIT;")
    def check(name, sql, expected):
        actual = execute(sql)
        assert actual == expected, (name, actual, expected)
        passed.append(name)
    check("backfill_uuid_and_textual_uuid", "SELECT count(*) FROM public_url_identifiers", "2")
    check("public_code_format", "SELECT bool_and(length(public_id)=12 AND public_id ~ '^[0-9A-Za-z]{12}$' AND public_id ~ '[0-9]') FROM public_url_identifiers", "t")
    check("stable_lookup", "SELECT eqms_ensure_public_url_identifier(record_id)=public_id FROM public_url_identifiers LIMIT 1", "t")
    check("source_rows_unchanged", "SELECT name FROM url_test_documents", "unchanged")
    execute("INSERT INTO url_test_documents VALUES ('33333333-3333-4333-8333-333333333333', 'new');")
    check("insert_trigger", "SELECT count(*) FROM public_url_identifiers WHERE record_id='33333333-3333-4333-8333-333333333333'", "1")
    execute("BEGIN; INSERT INTO url_test_documents VALUES ('44444444-4444-4444-8444-444444444444','rollback'); ROLLBACK;")
    check("transactional_allocation_rollback", "SELECT count(*) FROM public_url_identifiers WHERE record_id='44444444-4444-4444-8444-444444444444'", "0")
    execute("DELETE FROM url_test_documents WHERE id='33333333-3333-4333-8333-333333333333'")
    check("deleted_links_never_reused", "SELECT count(*) FROM public_url_identifiers WHERE record_id='33333333-3333-4333-8333-333333333333'", "1")
    key = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        codes = list(pool.map(lambda _: execute("SELECT eqms_ensure_public_url_identifier('" + key + "')"), range(32)))
    assert len(set(codes)) == 1
    passed.append("32_concurrent_allocations_converge")
    execute("INSERT INTO public_url_identifiers(record_id,public_id) VALUES (gen_random_uuid(),'0123456789aB'),(gen_random_uuid(),'0123456789AB')")
    check("case_sensitive_unique_codes", "SELECT count(*) FROM public_url_identifiers WHERE public_id IN ('0123456789aB','0123456789AB')", "2")
    execute("SELECT eqms_ensure_public_url_identifier(gen_random_uuid()) FROM generate_series(1,10000)")
    check("10000_allocations_valid_unique", "SELECT count(*)=count(DISTINCT public_id) AND bool_and(length(public_id)=12 AND public_id ~ '[0-9]') FROM public_url_identifiers", "t")
    check("actual_schema_primary_key_coverage", """SELECT count(*) FROM pg_constraint pk JOIN pg_class c ON c.oid=pk.conrelid
        JOIN pg_namespace ns ON ns.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=pk.conkey[1]
        WHERE pk.contype='p' AND cardinality(pk.conkey)=1 AND ns.nspname=current_schema()
        AND c.relname <> 'public_url_identifiers' AND a.atttypid IN ('uuid'::regtype,'text'::regtype,'varchar'::regtype,'bpchar'::regtype)
        AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND t.tgname='eqms_public_url_identifier')""", "0")
    # Deterministic collision injection in the isolated test DB only.
    execute("""CREATE SEQUENCE url_test_collision;
        CREATE OR REPLACE FUNCTION eqms_new_public_url_identifier() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
        BEGIN IF nextval('url_test_collision')=1 THEN RETURN '0123456789aB'; END IF; RETURN '9876543210xZ'; END; $$;""")
    check("public_collision_retried", "SELECT eqms_ensure_public_url_identifier(gen_random_uuid())", "9876543210xZ")
    result = {"passed": len(passed), "checks": passed, "source": "schema-only clone of current PostgreSQL; no source rows copied or changed"}
    (Path(__file__).parent / "migration_results.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result))
finally:
    execute('DROP DATABASE "' + DATABASE + '" WITH (FORCE);', "postgres")

