-- V985: a Training Assessment is never deleted; it is obsoleted (owner 2026-12-11). A draft is obsoleted by who may manage it, with a reason; an effective one by who may approve, with a
-- reason and a signature. The database refuses a delete and any change of an obsoleted row.
ALTER TABLE training_assessment_defs ADD COLUMN IF NOT EXISTS obsoleted_by UUID REFERENCES app_users(id);
ALTER TABLE training_assessment_defs ADD COLUMN IF NOT EXISTS obsoleted_at TIMESTAMPTZ;
ALTER TABLE training_assessment_defs ADD COLUMN IF NOT EXISTS obsolete_reason VARCHAR(2000);
ALTER TABLE training_assessment_defs ADD COLUMN IF NOT EXISTS obsolete_signature_id UUID;

CREATE OR REPLACE FUNCTION training_assessment_def_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'A training assessment cannot be deleted' USING ERRCODE = '0LPTR'; END IF;
    IF OLD.status = 'OBSOLETED' THEN RAISE EXCEPTION 'An obsoleted training assessment cannot be changed' USING ERRCODE = '0LPTR'; END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_training_assessment_def_guard ON training_assessment_defs;
CREATE TRIGGER trg_training_assessment_def_guard BEFORE UPDATE OR DELETE ON training_assessment_defs FOR EACH ROW EXECUTE FUNCTION training_assessment_def_guard();

INSERT INTO electronic_signature_meanings (id, code, display_name)
SELECT gen_random_uuid(), v.code, v.name
FROM (VALUES ('TRAINING_ASSESSMENT_OBSOLETED', 'Training Assessment Obsoleted')) AS v(code, name)
WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = v.code);

UPDATE permissions SET description = 'Create Training Assessments, and change, obsolete a draft of, send for approval or give a new revision to the ones this person created. Does not approve them.'
 WHERE code = 'training.assessment.manage';
UPDATE permissions SET description = 'Create Training Assessments, and change, obsolete a draft of, send for approval or give a new revision to any of them, whoever created it. Does not approve them.'
 WHERE code = 'training.assessment.manage_all';

-- the step Delete of a draft becomes Obsolete (its relation stays) in Workflow Authorization
UPDATE workflow_action_policies
   SET action_code = 'OBSOLETE', updated_at = now(), version = version + 1,
       description = 'A person who may manage the assessment obsoletes a draft assessment, with a reason.'
 WHERE module_key = 'TRAINING' AND object_type = 'TRAINING_ASSESSMENT' AND action_code = 'DELETE' AND from_status = 'DRAFT';

-- an effective assessment is obsoleted by who may approve
WITH inserted AS (
    INSERT INTO workflow_action_policies (id, module_key, workflow_key, object_type, action_code, from_status, required_permission_code, priority, active, is_system, description, relation_match_rule, created_at, updated_at, version)
    SELECT gen_random_uuid(), 'TRAINING', 'TRAINING_ASSESSMENT', 'TRAINING_ASSESSMENT', 'OBSOLETE', 'EFFECTIVE', 'training.assessment.approve', 100, TRUE, TRUE,
           'An approver obsoletes an effective assessment that has no open draft, with a reason and a signature.', 'ANY', now(), now(), 0
    WHERE NOT EXISTS (SELECT 1 FROM workflow_action_policies p WHERE p.module_key = 'TRAINING' AND p.object_type = 'TRAINING_ASSESSMENT' AND p.action_code = 'OBSOLETE' AND p.from_status = 'EFFECTIVE')
    RETURNING id
)
INSERT INTO workflow_action_policy_actors (id, policy_id, actor_type, actor_code, created_at)
SELECT gen_random_uuid(), i.id, 'PERMISSION', 'training.assessment.approve', now() FROM inserted i;

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active, forbidden)
SELECT gen_random_uuid(), p.id, d.id, FALSE, 100, TRUE, r.forbidden
FROM (VALUES
    ('TRAINING_ASSESSMENT', 'OBSOLETE', 'DRAFT', 'CAN_MANAGE', FALSE)
) AS r(object_type, action_code, from_status, relation_code, forbidden)
JOIN workflow_action_policies p ON p.module_key = 'TRAINING' AND p.object_type = r.object_type AND p.action_code = r.action_code AND p.from_status = r.from_status
JOIN authorization_relation_definitions d ON d.code = r.relation_code AND d.resource_type = r.object_type
ON CONFLICT (policy_id, relation_definition_id) DO NOTHING;
