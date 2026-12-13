-- Report templates (owner 2026-12-13): only the person who created a template may change it; an Administrator can hand it over with a reason.
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES app_users(id);
UPDATE report_definitions d SET owner_user_id = r.created_by_user_id
  FROM report_template_revisions r
 WHERE r.definition_code = d.code AND d.owner_user_id IS NULL AND r.created_by_user_id IS NOT NULL
   AND r.revision = (SELECT min(x.revision) FROM report_template_revisions x WHERE x.definition_code = d.code AND x.created_by_user_id IS NOT NULL);

-- Who rejected the revision and when, for the Signatures tab (the reason stays in approval_comment).
ALTER TABLE report_template_revisions ADD COLUMN IF NOT EXISTS rejected_by_user_id uuid REFERENCES app_users(id);
ALTER TABLE report_template_revisions ADD COLUMN IF NOT EXISTS rejected_at timestamptz;

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'reports.definition.transfer_owner', 'Transfer Report Template Ownership', p.category, p.module_key, p.group_key,
       'Hand a report template over to another person, with a reason, when the person who created it cannot look after it any more.', p.display_order, TRUE
  FROM permissions p
 WHERE p.code = 'reports.definition.manage' AND NOT EXISTS (SELECT 1 FROM permissions x WHERE x.code = 'reports.definition.transfer_owner');

INSERT INTO permission_sets (id, code, name, description)
SELECT gen_random_uuid(), 'REPORT_TEMPLATE_OWNER_TRANSFER', 'Reports - Template Ownership Transfer', 'Hands a report template over to another person.'
 WHERE NOT EXISTS (SELECT 1 FROM permission_sets WHERE code = 'REPORT_TEMPLATE_OWNER_TRANSFER');

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s JOIN permissions p ON p.code IN ('reports.definition.transfer_owner', 'reports.definition.view')
 WHERE s.code = 'REPORT_TEMPLATE_OWNER_TRANSFER'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id FROM roles r CROSS JOIN permission_sets s
 WHERE r.code = 'ADMINISTRATOR' AND s.code = 'REPORT_TEMPLATE_OWNER_TRANSFER'
   AND NOT EXISTS (SELECT 1 FROM access_profile_permission_sets x WHERE x.access_profile_id = r.id AND x.permission_set_id = s.id);
