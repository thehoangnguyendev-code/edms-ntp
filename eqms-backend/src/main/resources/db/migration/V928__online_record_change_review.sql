-- DEC-DOC-2026-12-06-02: what an update added, changed and removed is listed, kept with the version, and a document may allow additions only.
alter table online_record_settings add column append_only boolean not null default false;
alter table online_record_versions add column change_summary text;
