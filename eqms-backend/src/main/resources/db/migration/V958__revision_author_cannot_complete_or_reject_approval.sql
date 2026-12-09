-- Step 4 (separation of duties, record level). On a Revision the Author may not complete or reject the approval of their own record:
-- the AUTHOR relation becomes a forbidden relation of the global COMPLETE_APPROVAL and REJECT_APPROVAL policies, so the engine denies it at action
-- time even when the assignment step let it through. A Reviewer who is also the Approver stays allowed (owner decision D1).
-- Rows with a document type are left alone (they replace the global row for their type and are edited on purpose). An administrator can remove the
-- relation on the Workflow Authorization screen; the setting author_cannot_be_reviewer_or_approver still decides who may be assigned.

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active, created_at, updated_at, forbidden)
SELECT gen_random_uuid(), p.id, d.id, false, 900, true, now(), now(), true
FROM workflow_action_policies p
JOIN authorization_relation_definitions d ON d.code = 'AUTHOR' AND d.resource_type = 'REVISION'
WHERE p.object_type = 'REVISION' AND p.action_code IN ('COMPLETE_APPROVAL', 'REJECT_APPROVAL')
  AND p.document_type_id IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM workflow_action_policy_relations x
      WHERE x.policy_id = p.id AND x.relation_definition_id = d.id
  );

UPDATE workflow_action_policies SET version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code IN ('COMPLETE_APPROVAL', 'REJECT_APPROVAL') AND document_type_id IS NULL
  AND id IN (SELECT r.policy_id FROM workflow_action_policy_relations r
             JOIN authorization_relation_definitions d ON d.id = r.relation_definition_id
             WHERE d.code = 'AUTHOR' AND r.forbidden);
