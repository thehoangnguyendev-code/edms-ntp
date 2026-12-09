-- Step 3, Task 4 (owner decisions 2026-12-09). documents.workspace.manage is both a permission and, in the policies, a hidden "the DCO may act" relation.
-- This migration only ADDS and RE-POINTS; nothing is removed (documents.workspace.manage and its relation stay until the last task of step 3).
--
-- 1. New permission documents.workspace.operate, "operate Document Control", in the same group as documents.workspace.manage.
-- 2. It is granted to every Permission Set that holds documents.workspace.manage, so nobody loses a right and nobody gains one.
-- 3. A relation definition PERMISSION_DOCUMENTS_WORKSPACE_OPERATE is created for each resource type that has the old one, and every policy row that
--    pointed at the old relation now points at the new one.

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'documents.workspace.operate', 'Operate Document Control', category, module_key, group_key,
       'Operate Document Control on behalf of others: act on controlled copies and revisions that are not your own, as the Document Control Officer does. It does not permit editing another Author''s Draft source or content.',
       display_order + 1, requires_audit
FROM permissions WHERE code = 'documents.workspace.manage'
ON CONFLICT (code) DO NOTHING;

INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), i.permission_set_id, op.id
FROM permission_set_items i
JOIN permissions ws ON ws.id = i.permission_id AND ws.code = 'documents.workspace.manage'
JOIN permissions op ON op.code = 'documents.workspace.operate'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

INSERT INTO authorization_relation_definitions (id, code, display_name, resource_type, resolver_code, resolver_config, description, active, version, created_at, updated_at)
SELECT gen_random_uuid(), 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE', 'Holds permission documents.workspace.operate', d.resource_type,
       'PERMISSION_RESOLVER', '{"permissionCode": "documents.workspace.operate"}'::jsonb,
       'Actor holds permission documents.workspace.operate (any Access Profile granting it): may act on records that are not their own.',
       true, 0, now(), now()
FROM authorization_relation_definitions d
WHERE d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'
  AND NOT EXISTS (
      SELECT 1 FROM authorization_relation_definitions x
      WHERE x.code = 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE' AND x.resource_type = d.resource_type
  );

WITH repointed AS (
    UPDATE workflow_action_policy_relations r
    SET relation_definition_id = new_def.id, updated_at = now()
    FROM authorization_relation_definitions old_def, authorization_relation_definitions new_def
    WHERE r.relation_definition_id = old_def.id
      AND old_def.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'
      AND new_def.code = 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE'
      AND new_def.resource_type = old_def.resource_type
    RETURNING r.policy_id
)
UPDATE workflow_action_policies SET version = version + 1, updated_at = now()
WHERE id IN (SELECT policy_id FROM repointed);
