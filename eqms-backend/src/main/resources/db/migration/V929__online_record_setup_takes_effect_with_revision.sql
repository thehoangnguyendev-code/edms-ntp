-- DEC-DOC-2026-12-06-03: a change of "How the document is used" waits until a revision of the document becomes Effective.
-- online_record_settings / online_record_maintainers hold what is in force; these two hold what is waiting.
create table online_record_pending_settings (
    document_id uuid primary key references documents(id) on delete cascade,
    mode varchar(20) not null check (mode in ('NONE', 'SINGLE', 'PER_OBJECT', 'PER_USE')),
    approver_user_id uuid references app_users(id),
    append_only boolean not null default false,
    updated_by uuid not null references app_users(id),
    updated_at timestamptz not null default now()
);
create table online_record_pending_maintainers (
    document_id uuid not null references online_record_pending_settings(document_id) on delete cascade,
    user_id uuid not null references app_users(id),
    primary key (document_id, user_id)
);

-- a document that has never been Effective has nothing in force yet: what was chosen for it waits
insert into online_record_pending_settings(document_id, mode, approver_user_id, append_only, updated_by, updated_at)
select s.document_id, s.mode, s.approver_user_id, s.append_only, s.updated_by, s.updated_at from online_record_settings s
 where not exists (select 1 from document_revisions r where r.document_id = s.document_id and r.status_code in ('EFFECTIVE', 'OBSOLETED'));
insert into online_record_pending_maintainers(document_id, user_id)
select m.document_id, m.user_id from online_record_maintainers m join online_record_pending_settings p on p.document_id = m.document_id;
delete from online_record_maintainers where document_id in (select document_id from online_record_pending_settings);
delete from online_record_settings where document_id in (select document_id from online_record_pending_settings);
