-- Step 3, Task 3 (owner decisions 2026-12-09). evidence: docs/validation/evidence/authz_step3_2026_12_09/decision_matrix.md
--
-- 1. Seven policies required a specific permission AND (as their only relation) the permission documents.workspace.manage: a hidden second condition.
--    The relation is removed, so the specific permission alone decides. No one gains a right: every holder of these seven permissions already holds
--    documents.workspace.manage (9 of 9 on DEV). "Only the DCO" is kept by giving the specific permissions to the DCO profiles only.
-- 2. A requester can cancel their own controlled copy request: the OWNER relation (recipient, or requester when there is no recipient) is added next
--    to the existing one, so the DCO keeps the right to cancel for others.
-- 3. documents.revision.publish is taken from the QUALITY profile's permission set. Publish stays a DCO duty (decision 07/11); this clears the way for
--    the Publish policy to ask for documents.revision.publish instead of documents.workspace.manage without giving QA a right it never had.

WITH target AS (
    SELECT p.id
    FROM workflow_action_policies p
    JOIN (VALUES
        ('CONTROLLED_COPY', 'EXPIRE_COPY', 'DISTRIBUTED', 'documents.controlled_copy.expire'),
        ('CONTROLLED_COPY', 'EXPIRE_COPY', 'READY_FOR_DISTRIBUTION', 'documents.controlled_copy.expire'),
        ('CONTROLLED_COPY', 'RECALL_COPY', 'DISTRIBUTED', 'documents.controlled_copy.recall'),
        ('CONTROLLED_COPY', 'RECALL_COPY', 'READY_FOR_DISTRIBUTION', 'documents.controlled_copy.recall'),
        ('CONTROLLED_COPY', 'REPLACE_LOST_DAMAGED', 'OBSOLETED', 'documents.controlled_copy.replace_lost_damaged'),
        ('CONTROLLED_COPY_BATCH', 'RECALL_BATCH', 'DISTRIBUTED', 'documents.controlled_copy.recall'),
        ('REVISION', 'OBSOLETE', 'EFFECTIVE', 'documents.revision.obsolete')
    ) AS v(object_type, action_code, from_status, required_permission)
      ON p.object_type = v.object_type AND p.action_code = v.action_code AND p.from_status = v.from_status
     AND p.required_permission_code = v.required_permission
    WHERE p.document_type_id IS NULL
),
removed AS (
    DELETE FROM workflow_action_policy_relations r
    USING workflow_action_policies p, authorization_relation_definitions d
    WHERE r.policy_id = p.id
      AND r.relation_definition_id = d.id
      AND p.id IN (SELECT id FROM target)
      AND d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'
      AND d.resource_type = p.object_type
      AND p.document_type_id IS NULL
    RETURNING r.policy_id
)
UPDATE workflow_action_policies SET version = version + 1, updated_at = now()
WHERE id IN (SELECT policy_id FROM removed);

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active, created_at, updated_at, forbidden)
SELECT gen_random_uuid(), p.id, d.id, false, 100, true, now(), now(), false
FROM workflow_action_policies p
JOIN authorization_relation_definitions d ON d.code = 'OWNER' AND d.resource_type = 'CONTROLLED_COPY'
WHERE p.object_type = 'CONTROLLED_COPY' AND p.action_code = 'CANCEL_REQUEST' AND p.from_status = 'READY_FOR_DISTRIBUTION'
  AND p.document_type_id IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM workflow_action_policy_relations x
      WHERE x.policy_id = p.id AND x.relation_definition_id = d.id
  );

UPDATE workflow_action_policies SET version = version + 1, updated_at = now()
WHERE object_type = 'CONTROLLED_COPY' AND action_code = 'CANCEL_REQUEST' AND from_status = 'READY_FOR_DISTRIBUTION' AND document_type_id IS NULL;

DELETE FROM permission_set_items i
USING permission_sets ps, permissions perm
WHERE i.permission_set_id = ps.id
  AND i.permission_id = perm.id
  AND perm.code = 'documents.revision.publish'
  AND ps.name = 'Quality managed permissions'
  AND EXISTS (
      SELECT 1 FROM access_profile_permission_sets aps
      JOIN roles r ON r.id = aps.access_profile_id
      WHERE aps.permission_set_id = ps.id AND r.code = 'QUALITY'
  )
  AND NOT EXISTS (
      SELECT 1 FROM access_profile_permission_sets aps2
      JOIN roles r2 ON r2.id = aps2.access_profile_id
      WHERE aps2.permission_set_id = ps.id AND r2.code <> 'QUALITY'
  );
