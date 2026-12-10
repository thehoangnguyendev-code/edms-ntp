-- The Segregation of Duties screen becomes the only place to change a "not the same person" rule (the Workflow Authorization editor shows them read only),
-- so every rule the engine enforces must be listed there. Rules added after V821 were not: the author of a revision at approval, the first content approver
-- and some steps of the training matrix and requirement. Each is listed as it is (ON); nothing about who may act changes here.
INSERT INTO separation_rule_catalog (module_key, workflow_key, object_type, action_code, from_status, relation_code, description)
SELECT DISTINCT p.module_key, p.workflow_key, p.object_type, p.action_code, p.from_status, d.code, d.description
FROM workflow_action_policy_relations r
JOIN workflow_action_policies p ON p.id = r.policy_id AND p.document_type_id IS NULL
JOIN authorization_relation_definitions d ON d.id = r.relation_definition_id
WHERE r.forbidden AND r.active
ON CONFLICT ON CONSTRAINT uq_separation_rule_catalog DO NOTHING;

-- Decision D2: whoever wrote the record cannot approve it, and that cannot be switched off.
UPDATE separation_rule_catalog SET locked = true
WHERE (object_type = 'REVISION' AND action_code = 'COMPLETE_APPROVAL' AND relation_code = 'AUTHOR')
   OR (object_type = 'TRAINING_ACTIVITY' AND action_code = 'CONTENT_APPROVE_FIRST' AND relation_code = 'CONTENT_CREATOR');
