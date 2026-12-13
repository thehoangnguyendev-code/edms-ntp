-- Owner decision 2026-12-12.
-- (1) The rule "Complete Training" of a revision (Document Control) is the same on every installation. DEV has no required permission and lets
--     the holders of the three training-completion permissions complete (this is also the system default in WorkflowActionDefaultPolicyRegistry);
--     a database made from scratch still asked for documents.revision.complete_training or for documents.workspace.operate. On DEV nothing changes.
-- (2) That old permission is no longer asked by any rule: it is deleted.
-- (3) Saving the details of a document is decided by one permission, documents.document.configure_next_metadata (the server has used only that one).
--     documents.document.update_metadata, which only the screen looked at, and its Draft rule that no code read, are deleted.

INSERT INTO authorization_relation_definitions (id, code, display_name, resource_type, resolver_code, resolver_config, description, active, version)
SELECT gen_random_uuid(), 'PERMISSION_' || upper(regexp_replace(p.code, '[^a-zA-Z0-9]+', '_', 'g')), 'Holds permission ' || p.code, 'REVISION', 'PERMISSION_RESOLVER',
       jsonb_build_object('permissionCode', p.code),
       'Authorized by holding this permission, independent of any resource-state relation.', true, 0
FROM (VALUES ('documents.training.complete'), ('documents.training.manage'), ('training.material.manage')) AS p(code)
ON CONFLICT (code, resource_type) DO NOTHING;

UPDATE workflow_action_policies SET required_permission_code = '', updated_at = now()
 WHERE module_key = 'DOCUMENT_CONTROL' AND object_type = 'REVISION' AND action_code = 'COMPLETE_TRAINING' AND from_status = 'PENDING_TRAINING'
   AND document_type_id IS NULL AND required_permission_code <> '';

DELETE FROM workflow_action_policy_relations r USING workflow_action_policies p
 WHERE r.policy_id = p.id AND p.module_key = 'DOCUMENT_CONTROL' AND p.object_type = 'REVISION' AND p.action_code = 'COMPLETE_TRAINING' AND p.from_status = 'PENDING_TRAINING'
   AND p.document_type_id IS NULL
   AND r.relation_definition_id NOT IN (SELECT id FROM authorization_relation_definitions WHERE resource_type = 'REVISION'
        AND code IN ('PERMISSION_DOCUMENTS_TRAINING_COMPLETE', 'PERMISSION_DOCUMENTS_TRAINING_MANAGE', 'PERMISSION_TRAINING_MATERIAL_MANAGE'));

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active)
SELECT gen_random_uuid(), p.id, d.id, false, 100, true
  FROM workflow_action_policies p
  JOIN authorization_relation_definitions d ON d.resource_type = 'REVISION'
   AND d.code IN ('PERMISSION_DOCUMENTS_TRAINING_COMPLETE', 'PERMISSION_DOCUMENTS_TRAINING_MANAGE', 'PERMISSION_TRAINING_MATERIAL_MANAGE')
 WHERE p.module_key = 'DOCUMENT_CONTROL' AND p.object_type = 'REVISION' AND p.action_code = 'COMPLETE_TRAINING' AND p.from_status = 'PENDING_TRAINING'
   AND p.document_type_id IS NULL
ON CONFLICT (policy_id, relation_definition_id) DO NOTHING;

DELETE FROM workflow_action_policy_actors a USING workflow_action_policies p
 WHERE a.policy_id = p.id AND p.object_type = 'DOCUMENT' AND p.action_code = 'UPDATE_METADATA' AND p.required_permission_code = 'documents.document.update_metadata';
DELETE FROM workflow_action_policy_relations r USING workflow_action_policies p
 WHERE r.policy_id = p.id AND p.object_type = 'DOCUMENT' AND p.action_code = 'UPDATE_METADATA' AND p.required_permission_code = 'documents.document.update_metadata';
DELETE FROM workflow_action_policies WHERE object_type = 'DOCUMENT' AND action_code = 'UPDATE_METADATA' AND required_permission_code = 'documents.document.update_metadata';

DELETE FROM sod_constraints WHERE permission_code_a IN ('documents.revision.complete_training', 'documents.document.update_metadata')
   OR permission_code_b IN ('documents.revision.complete_training', 'documents.document.update_metadata');
DELETE FROM permission_set_items
 WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('documents.revision.complete_training', 'documents.document.update_metadata'));
DELETE FROM permissions WHERE code IN ('documents.revision.complete_training', 'documents.document.update_metadata');
