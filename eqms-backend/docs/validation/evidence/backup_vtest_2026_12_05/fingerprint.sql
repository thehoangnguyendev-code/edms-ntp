select 'documents', count(*)::text from documents
union all select 'document_revisions', count(*)::text from document_revisions
union all select 'electronic_signatures', count(*)::text from electronic_signatures
union all select 'app_users', count(*)::text from app_users
union all select 'document names md5', md5(string_agg(coalesce(document_name,''), '|' order by id)) from documents
union all select 'audit_logs up to T', count(*)::text from audit_logs where created_at <= :'t'::timestamptz
union all select 'vt_probe rows', coalesce(string_agg(note, ', ' order by note), '(none)') from vt_probe
