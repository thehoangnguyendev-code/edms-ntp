-- Owner 2026-12-10: whoever may see a record (open it, edit, review, approve it...) may preview its file. The permissions that only
-- opened a file are removed. Who may see which record is unchanged: it is decided by record visibility and workflow relations, and
-- download, print, upload and edit keep their own permissions.

-- The controlled copy preview rules keep their relations; a blank permission is how a relation-only rule is written.
UPDATE workflow_action_policies
SET required_permission_code = '', updated_at = now()
WHERE required_permission_code = 'documents.controlled_copy.view_file';

UPDATE report_definitions
SET access_policy = jsonb_set(access_policy, '{permission}', '"documents.document.view"'), updated_at = now()
WHERE access_policy ->> 'permission' = 'documents.revision.preview';

-- permission_set_items follows by ON DELETE CASCADE.
DELETE FROM permissions
WHERE code IN ('documents.revision.preview', 'documents.document.preview_published', 'documents.controlled_copy.view_file',
               'documents.controlled_copy.view_evidence', 'documents.uncontrolled_copy.view_file',
               'documents.uncontrolled_copy.preview_file');
