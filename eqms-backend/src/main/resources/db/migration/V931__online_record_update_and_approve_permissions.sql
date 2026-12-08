-- DEC-DOC-2026-12-06-05: who may update and who may approve is a permission as well as a name on the document.
-- view: read; update: open, edit, submit; approve: approve or send back; manage: set up, create, see working versions, discard anyone's.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
VALUES
    (gen_random_uuid(), 'documents.online_record.update', 'Update Online Records', 'Document Control', 'documents', 'document_control_access',
     'Opens a record for update, edits and submits it, and discards its own working version; only for a record of a document the person is named to update.', 786, TRUE),
    (gen_random_uuid(), 'documents.online_record.approve', 'Approve Online Records', 'Document Control', 'documents', 'document_control_access',
     'Approves or sends back an update of a record; only for a document the person is named to approve, and never an update the person made.', 787, TRUE)
ON CONFLICT (code) DO NOTHING;

-- What people could do before they keep: whoever manages the Document Control workspace updates and approves; whoever approves revisions approves records.
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), psi.permission_set_id, c.id
  FROM permission_set_items psi
  JOIN permissions o ON o.id = psi.permission_id AND o.code IN ('documents.workspace.manage', 'documents.online_record.manage')
  CROSS JOIN permissions c
 WHERE c.code IN ('documents.online_record.update', 'documents.online_record.approve')
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), psi.permission_set_id, c.id
  FROM permission_set_items psi
  JOIN permissions o ON o.id = psi.permission_id AND o.code = 'documents.revision.approve'
  CROSS JOIN permissions c
 WHERE c.code IN ('documents.online_record.approve')
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;
