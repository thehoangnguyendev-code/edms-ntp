-- Step 3, Task 6 (owner confirmed 2026-12-09). documents.workspace.manage is replaced by documents.workspace.operate (V950) and by the granular
-- permissions that name each action (V951). No code, policy or SoD rule reads it any more (checked on DEV: 0 SoD rows, 0 policy rows, 0 source files).
-- Rollback: re-insert the permission and re-grant it to the permission sets that hold documents.workspace.operate (the same 7 sets that held it).

DELETE FROM permission_set_items
WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'documents.workspace.manage');

DELETE FROM permissions WHERE code = 'documents.workspace.manage';

-- The old relation definitions were repointed by V950 and are unused; remove only if no policy row still points at them.
DELETE FROM authorization_relation_definitions d
WHERE d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'
  AND NOT EXISTS (SELECT 1 FROM workflow_action_policy_relations r WHERE r.relation_definition_id = d.id);
