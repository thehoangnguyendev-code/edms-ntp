-- Owner decision 2026-12-10: a revision is cancelled only while it is a Draft, by the Author or a Co-Author named on it, or by Document Control; each also
-- needs documents.revision.cancel. This takes back the CANCEL part of V965, which left the permission alone as the whole rule.
UPDATE workflow_action_policies SET active = FALSE, version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code = 'CANCEL' AND active AND from_status <> 'DRAFT';

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active, forbidden, created_at, updated_at)
SELECT gen_random_uuid(), p.id, d.id, FALSE, 100, TRUE, FALSE, now(), now()
FROM workflow_action_policies p
JOIN authorization_relation_definitions d ON d.resource_type = 'REVISION' AND d.code IN ('AUTHOR', 'CO_AUTHOR', 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE')
WHERE p.object_type = 'REVISION' AND p.action_code = 'CANCEL' AND p.from_status = 'DRAFT' AND p.active
  AND NOT EXISTS (SELECT 1 FROM workflow_action_policy_relations x WHERE x.policy_id = p.id AND x.relation_definition_id = d.id);

UPDATE workflow_action_policy_relations r SET active = TRUE, forbidden = FALSE, updated_at = now()
FROM workflow_action_policies p, authorization_relation_definitions d
WHERE r.policy_id = p.id AND d.id = r.relation_definition_id AND p.object_type = 'REVISION' AND p.action_code = 'CANCEL' AND p.from_status = 'DRAFT' AND p.active
  AND d.code IN ('AUTHOR', 'CO_AUTHOR', 'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE') AND NOT r.active;

UPDATE workflow_action_policies SET relation_match_rule = 'ANY', required_permission_code = 'documents.revision.cancel', version = version + 1, updated_at = now()
WHERE object_type = 'REVISION' AND action_code = 'CANCEL' AND from_status = 'DRAFT' AND active;

-- The standard DCO profile (V959) did not hold documents.workspace.operate, so the system did not count its holders as Document Control.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s JOIN permissions p ON p.code = 'documents.workspace.operate'
WHERE s.code = 'PS_DC_DCO'
  AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);
