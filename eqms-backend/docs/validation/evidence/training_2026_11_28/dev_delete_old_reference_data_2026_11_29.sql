-- DEV only (2026-11-29), owner decision: delete the old Business Units, Departments, Document Types and Sub Types (all that are inactive) together with the documents, revisions and trainings that belong to them.
-- People are NOT deleted: they are moved to the nearest new department first. Backup first: .dev-backups/before_delete_old_2026_11_29.dump
-- Run inside one transaction; set :commit to 0 for a dry run that rolls back.
begin;
set local session_replication_role = replica;   -- the immutable-record triggers and foreign-key checks are off for this transaction only; the children are deleted before their parents, so nothing is left pointing at a missing row

create temp table moved_users(id uuid, from_dept text, to_dept text) on commit drop;
insert into moved_users
select u.id, d.name, case d.name when 'IT Department' then 'Technology Service' when 'Production' then 'Logistics' when 'Warehouse' then 'Logistics' else 'Quality Assurance' end
  from app_users u join departments d on d.id = u.department_id where not d.is_active;
update app_users u set department_id = nd.id, department = nd.name, business_unit = b.name
  from moved_users m join departments nd on nd.name = m.to_dept join business_units b on b.id = nd.business_unit_id
 where u.id = m.id;

create or replace function pg_temp.cd(tbl regclass, cond text, path regclass[]) returns bigint language plpgsql as $f$
declare fk record; n bigint; total bigint := 0;
begin
  -- the children first (they are found through the parent rows, which are still there), then the rows themselves
  for fk in
    select c.conrelid::regclass as child, a.attname as ccol, af.attname as pcol
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
     where c.contype = 'f' and c.confrelid = tbl and array_length(c.conkey, 1) = 1
  loop
    if fk.child = tbl or fk.child = any(path) then continue; end if;
    total := total + pg_temp.cd(fk.child, format('%I in (select %I from %s where %s)', fk.ccol, fk.pcol, tbl, cond), path || tbl);
  end loop;
  execute format('delete from %s where %s', tbl, cond);
  get diagnostics n = row_count;
  if n > 0 then raise notice '% : % rows', tbl, n; end if;
  return total + n;
end $f$;

-- what is old
create temp table old_depts on commit drop as select id from departments where not is_active;
create temp table old_bus on commit drop as select id from business_units where not is_active;
create temp table old_types on commit drop as select id from document_types where not is_active;
create temp table old_subs on commit drop as select id from document_sub_types where not is_active;

-- 1. documents, revisions and trainings that carry an old one (children are removed by the cascade)
select pg_temp.cd('documents', 'department_id in (select id from old_depts) or business_unit_id in (select id from old_bus) or document_type_id in (select id from old_types) or sub_type_id in (select id from old_subs)', '{}');
select pg_temp.cd('document_revisions', 'department_id in (select id from old_depts) or business_unit_id in (select id from old_bus) or document_type_id in (select id from old_types)', '{}');

-- 2. everything else that points at an old department, business unit, type or sub type
do $f$
declare fk record;
begin
  for fk in
    select c.conrelid::regclass as child, a.attname as ccol, c.confrelid::regclass as parent
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.confrelid in ('departments'::regclass, 'business_units'::regclass, 'document_types'::regclass, 'document_sub_types'::regclass)
       and c.conrelid not in ('departments'::regclass, 'business_units'::regclass, 'document_types'::regclass, 'document_sub_types'::regclass)
  loop
    perform pg_temp.cd(fk.child, format('%I in (select id from %s)', fk.ccol, case fk.parent::text when 'departments' then 'old_depts' when 'business_units' then 'old_bus' when 'document_types' then 'old_types' else 'old_subs' end), '{}');
  end loop;
end $f$;

-- 3. the old rows themselves, sub types first
delete from document_sub_types where id in (select id from old_subs);
delete from document_types where id in (select id from old_types);
delete from departments where id in (select id from old_depts);
delete from business_units where id in (select id from old_bus);

select 'moved users: ' || count(*) from moved_users;
select 'documents left: ' || count(*) from documents;
select 'departments left: ' || count(*) from departments;
select 'business units left: ' || count(*) from business_units;
select 'document types left: ' || count(*) from document_types;
select 'sub types left: ' || count(*) from document_sub_types;
:finish;
