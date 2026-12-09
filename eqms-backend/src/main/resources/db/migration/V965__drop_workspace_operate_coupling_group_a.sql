-- Plan step 3, group A (owner: apply the proposal). These rules asked for the specific permission AND the relation "holds documents.workspace.operate",
-- where the relation was the ONLY relation of the rule: cancel a Revision (every state), generate and regenerate the review snapshot, cancel a copy batch request.
-- The specific permission now decides alone. People who hold the specific permission without documents.workspace.operate gain it (measured on DEV 2026-12-09:
-- documents.revision.cancel 2 people, documents.revision.submit_review 5, documents.controlled_copy.cancel_request 10, listed in the change record).
-- A rule that has another relation next to it (the copy cancel with OWNER) is not touched. Rows with a document type are left alone.
DELETE FROM workflow_action_policy_relations r
USING workflow_action_policies p, authorization_relation_definitions d
WHERE r.policy_id = p.id AND d.id = r.relation_definition_id
  AND d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE' AND NOT r.forbidden
  AND p.document_type_id IS NULL
  AND ((p.object_type = 'REVISION' AND p.action_code IN ('CANCEL', 'GENERATE_REVIEW_SNAPSHOT', 'REGENERATE_SNAPSHOT'))
    OR (p.object_type = 'CONTROLLED_COPY_BATCH' AND p.action_code = 'CANCEL_REQUEST'))
  AND NOT EXISTS (SELECT 1 FROM workflow_action_policy_relations o
                  WHERE o.policy_id = p.id AND o.id <> r.id AND NOT o.forbidden AND o.active);

UPDATE workflow_action_policies p SET version = version + 1, updated_at = now()
WHERE p.document_type_id IS NULL
  AND ((p.object_type = 'REVISION' AND p.action_code IN ('CANCEL', 'GENERATE_REVIEW_SNAPSHOT', 'REGENERATE_SNAPSHOT'))
    OR (p.object_type = 'CONTROLLED_COPY_BATCH' AND p.action_code = 'CANCEL_REQUEST'));
