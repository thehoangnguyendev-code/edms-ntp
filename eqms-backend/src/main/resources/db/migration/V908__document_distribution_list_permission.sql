-- Owner instruction 2026-12-01: changing the Distribution List of a document has its own permission, assigned through the Access Profiles and Permission Sets like any other. Before, the code asked for
-- the broad `documents.workspace.manage` (which also publishes, obsoletes, ...), and the Author and Co-Author of a draft could change the list as well; now only a person who holds
-- `documents.distribution.manage` can. No profile is named in the code. Everybody who holds `documents.workspace.manage` today also gets the new permission, so nobody who could change the list as
-- Document Control loses the right by this change; to narrow it is a later, per-profile decision in the Access Profiles screen. The Author and the Co-Author lose the right (the instruction).
-- Forward-only and idempotent. Rollback (if needed): delete the permission_set_items and the permission with this code.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
VALUES
    (gen_random_uuid(), 'documents.distribution.manage', 'Manage Distribution List',
     'Document Control', 'documents', 'document_control_access',
     'Changes the Distribution List of a document or revision: the departments the document is distributed to (free before the approval is complete, add-only while the revision is in Pending Training).', 783, TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), psi.permission_set_id, c.id
  FROM permission_set_items psi
  JOIN permissions o ON o.id = psi.permission_id AND o.code = 'documents.workspace.manage'
  CROSS JOIN permissions c
 WHERE c.code = 'documents.distribution.manage'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;
