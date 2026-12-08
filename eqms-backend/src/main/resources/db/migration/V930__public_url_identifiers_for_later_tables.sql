-- V890: every table with a single UUID (or UUID-shaped) primary key registers a public browser identifier, so no UUID shows in an address.
-- Tables created after V890 did not; register every one that is still missing.
do $$
declare item record;
begin
    for item in
        select c.oid::regclass as target, a.attname as key_column
        from pg_constraint pk
        join pg_class c on c.oid = pk.conrelid
        join pg_namespace ns on ns.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum = pk.conkey[1]
        where pk.contype = 'p' and cardinality(pk.conkey) = 1
          and ns.nspname = current_schema() and c.relname <> 'public_url_identifiers'
          and a.atttypid in ('uuid'::regtype, 'text'::regtype, 'varchar'::regtype, 'bpchar'::regtype)
          and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'eqms_public_url_identifier')
    loop
        perform eqms_register_public_url_table(item.target, item.key_column);
    end loop;
end;
$$;
