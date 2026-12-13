-- REPORT-TEMPLATE-CANCEL-OBSOLETE-2026-12-13 (owner): a template that has never been effective is cancelled (from Draft only); an effective template is made obsolete.
-- Both end the template for good, unlike Disable, which only stops its use and can be undone. Each has its own permission. The record is kept.
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS retired_status varchar(20);
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS retired_at timestamptz;
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS retired_by_user_id uuid REFERENCES app_users(id);
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS retired_reason varchar(1000);
ALTER TABLE report_definitions ADD COLUMN IF NOT EXISTS retired_signature_id varchar(100);
ALTER TABLE report_definitions DROP CONSTRAINT IF EXISTS report_definitions_retired_status_check;
ALTER TABLE report_definitions ADD CONSTRAINT report_definitions_retired_status_check CHECK (retired_status IN ('CANCELLED', 'OBSOLETE'));

INSERT INTO electronic_signature_meanings (id, code, display_name)
SELECT gen_random_uuid(), v.code, v.name
  FROM (VALUES
        ('REPORT_TEMPLATE_CANCELLATION', 'Report Template Cancelled'),
        ('REPORT_TEMPLATE_OBSOLETION', 'Report Template Obsoleted')) AS v(code, name)
 WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = v.code);

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), v.code, v.name, p.category, p.module_key, p.group_key, v.description, p.display_order, TRUE
  FROM permissions p
 CROSS JOIN (VALUES
        ('reports.definition.cancel', 'Cancel Report Templates', 'Cancels your own report template while it is a draft that was never effective. A cancelled template stays on record and cannot be used again.'),
        ('reports.definition.obsolete', 'Obsolete Report Templates', 'Makes an effective report template obsolete for good, with a reason and a signature. To stop it for a while, disable it instead.')
       ) AS v(code, name, description)
 WHERE p.code = 'reports.definition.manage' AND NOT EXISTS (SELECT 1 FROM permissions x WHERE x.code = v.code);

INSERT INTO permission_sets (id, code, name, description)
SELECT gen_random_uuid(), v.code, v.name, v.description
  FROM (VALUES
        ('REPORT_TEMPLATE_CANCEL', 'Reports - Template Cancel', 'Cancels a draft report template.'),
        ('REPORT_TEMPLATE_OBSOLETE', 'Reports - Template Obsolete', 'Makes an effective report template obsolete.')) AS v(code, name, description)
 WHERE NOT EXISTS (SELECT 1 FROM permission_sets s WHERE s.code = v.code);

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id
  FROM (VALUES
        ('REPORT_TEMPLATE_CANCEL', 'reports.definition.cancel'), ('REPORT_TEMPLATE_CANCEL', 'reports.definition.view'),
        ('REPORT_TEMPLATE_OBSOLETE', 'reports.definition.obsolete'), ('REPORT_TEMPLATE_OBSOLETE', 'reports.definition.view')) AS v(set_code, permission_code)
  JOIN permission_sets s ON s.code = v.set_code
  JOIN permissions p ON p.code = v.permission_code
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id
  FROM (VALUES
        -- whoever may cancel may also make obsolete (owner 2026-12-13); the report approver makes obsolete as well
        ('AP_RPT_AUTHOR', 'REPORT_TEMPLATE_CANCEL'), ('AP_RPT_AUTHOR', 'REPORT_TEMPLATE_OBSOLETE'), ('AP_RPT_APPROVER', 'REPORT_TEMPLATE_OBSOLETE'),
        ('ADMINISTRATOR', 'REPORT_TEMPLATE_CANCEL'), ('ADMINISTRATOR', 'REPORT_TEMPLATE_OBSOLETE')) AS v(role_code, set_code)
  JOIN roles r ON r.code = v.role_code
  JOIN permission_sets s ON s.code = v.set_code
 WHERE NOT EXISTS (SELECT 1 FROM access_profile_permission_sets x WHERE x.access_profile_id = r.id AND x.permission_set_id = s.id);

-- Both actions are decided in Workflow Authorization like the other actions of the life of a template (V809).
WITH inserted AS (
    INSERT INTO workflow_action_policies (
        id, module_key, workflow_key, object_type, action_code, from_status,
        required_permission_code, priority, active, is_system, description, created_at, updated_at, version)
    SELECT gen_random_uuid(), 'REPORT', 'REPORT_TEMPLATE', 'REPORT_TEMPLATE', v.action_code, 'ANY',
           v.permission, 100, TRUE, TRUE, v.description, now(), now(), 0
    FROM (VALUES
        ('CANCEL', 'reports.definition.cancel', 'A holder of the cancel permission cancels a draft template that was never effective.'),
        ('OBSOLETE', 'reports.definition.obsolete', 'A holder of the obsolete permission makes an effective template obsolete.')
    ) AS v(action_code, permission, description)
    WHERE NOT EXISTS (
        SELECT 1 FROM workflow_action_policies p
        WHERE p.module_key = 'REPORT' AND p.workflow_key = 'REPORT_TEMPLATE' AND p.object_type = 'REPORT_TEMPLATE'
          AND p.action_code = v.action_code AND p.from_status = 'ANY' AND p.document_type_id IS NULL)
    RETURNING id, required_permission_code
)
INSERT INTO workflow_action_policy_actors (id, policy_id, actor_type, actor_code, created_at)
SELECT gen_random_uuid(), i.id, 'PERMISSION', i.required_permission_code, now() FROM inserted i;

-- The training matrix is reviewed, not approved (owner 2026-12-13). New signatures carry TRAINING_MATRIX_REVIEWED (V878); those already given keep TRAINING_MATRIX_APPROVED.
-- Permission codes do not change; only the words.
UPDATE permissions SET name = 'Review Training Matrices',
    description = 'Reviews or rejects a matrix sent to you, never one you prepared. Matrices of other departments need access to those departments.'
 WHERE code = 'training.matrix.approve';
UPDATE permission_sets SET name = 'Training - Matrix Review', description = 'Reviews or rejects a training matrix when designated.'
 WHERE code = 'TRAINING_MATRIX_APPROVE' AND name = 'Training - Matrix Approve';
