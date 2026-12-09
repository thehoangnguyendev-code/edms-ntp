-- Step 3, Task 5. Four policy rows still named documents.workspace.manage as their REQUIRED permission. Each now requires the permission that
-- says what the action is. Checked on DEV before writing this: every Access Profile that holds documents.workspace.manage also holds all three
-- granular permissions, and no profile holds documents.document.obsolete without documents.workspace.manage, so nobody gains or loses a right.
-- Nothing is deleted; documents.workspace.manage itself is retired in a later migration.

UPDATE workflow_action_policies
SET required_permission_code = 'documents.revision.publish', version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code = 'PUBLISH' AND from_status = 'READY_FOR_PUBLISHING'
  AND required_permission_code = 'documents.workspace.manage';

UPDATE workflow_action_policies
SET required_permission_code = 'documents.revision.cancel', version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code = 'CANCEL' AND from_status = 'DRAFT'
  AND required_permission_code = 'documents.workspace.manage';

UPDATE workflow_action_policies
SET required_permission_code = 'documents.document.obsolete', version = version + 1, updated_at = now()
WHERE object_type = 'DOCUMENT' AND action_code = 'OBSOLETE' AND from_status = 'ACTIVE'
  AND required_permission_code = 'documents.workspace.manage';

UPDATE lifecycle_state_policies
SET required_permission_code = 'documents.document.obsolete', version = version + 1, updated_at = now()
WHERE object_type = 'DOCUMENT' AND status_code = 'ACTIVE'
  AND required_permission_code = 'documents.workspace.manage';

-- Legacy actor row (inactive path, kept for history): the permission it names is now the operate permission.
UPDATE workflow_action_policy_actors
SET actor_code = 'documents.workspace.operate'
WHERE actor_type = 'PERMISSION' AND actor_code = 'documents.workspace.manage';
