-- Plan steps 3 and 4 (owner: do all but the AI layer).
-- 1. Publishing a Revision needed documents.revision.publish AND the relation "holds documents.workspace.operate". No active user holds the first
--    without the second, so dropping the relation changes nobody's rights; it only makes the rule say what it means (one permission).
DELETE FROM workflow_action_policy_relations r
USING workflow_action_policies p, authorization_relation_definitions d
WHERE r.policy_id = p.id AND d.id = r.relation_definition_id
  AND p.object_type = 'REVISION' AND p.action_code = 'PUBLISH' AND p.document_type_id IS NULL
  AND d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE';

UPDATE workflow_action_policies SET version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code = 'PUBLISH' AND document_type_id IS NULL;

-- 2. Decision D8: the person who edits Permission Sets or assigns Access Profiles should not also approve GMP records (they could grant themselves
--    the right). The eight rules were seeded off by V946 awaiting QA; they are switched on as warnings (WARN), not blocks, as proposed.
UPDATE sod_constraints
SET active = true, updated_at = now(), version = version + 1
WHERE system AND NOT active AND severity = 'WARN'
  AND permission_code_a IN ('security.permission_sets.update', 'security.access_profiles.assign')
  AND permission_code_b IN ('documents.revision.approve', 'training.matrix.approve', 'training.content.approve', 'reports.definition.approve');
