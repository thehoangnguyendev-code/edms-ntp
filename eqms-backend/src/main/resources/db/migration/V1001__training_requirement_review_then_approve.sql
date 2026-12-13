-- Owner decision 2026-12-13: a training requirement is Draft, Pending Review, Pending Approval, Effective (replaces the single approval step of V987, for the
-- requirement only). The preparer names a reviewer and an approver; only those two may act. Every transition is signed, a rejection included.
--
-- Rollback (if needed): restore the database from the backup taken before the upgrade.

ALTER TABLE training_requirements DISABLE TRIGGER trg_training_requirement_guard;

ALTER TABLE training_requirements ADD COLUMN reviewer_user_id UUID REFERENCES app_users(id);
ALTER TABLE training_requirements ADD COLUMN approver_user_id UUID REFERENCES app_users(id);
ALTER TABLE training_requirements ADD COLUMN rejected_by UUID REFERENCES app_users(id);
ALTER TABLE training_requirements ADD COLUMN rejected_at TIMESTAMPTZ;
ALTER TABLE training_requirements ADD COLUMN rejected_signature_id UUID;

-- A record that waits today waits for its approver: it is Pending Approval.
ALTER TABLE training_requirements DROP CONSTRAINT training_requirements_status_check;
UPDATE training_requirements SET status = 'PENDING_APPROVAL' WHERE status = 'PENDING_REVIEW';
ALTER TABLE training_requirements ADD CONSTRAINT training_requirements_status_check CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'PENDING_APPROVAL', 'EFFECTIVE'));

-- The approver already named on a waiting or finished record is kept on the record.
UPDATE training_requirements r SET approver_user_id = a.assignee_user_id
  FROM training_approval_assignments a
 WHERE a.object_type = 'TRAINING_REQUIREMENT' AND a.object_id = r.id AND a.step_code = 'REQUIREMENT_APPROVE' AND a.status = 'PENDING';

ALTER TABLE training_requirements ENABLE TRIGGER trg_training_requirement_guard;

-- Signature meaning of a rejection (matrix and requirement).
INSERT INTO electronic_signature_meanings (id, code, display_name, action_name)
SELECT gen_random_uuid(), v.code, v.name, v.name
  FROM (VALUES ('TRAINING_REQUIREMENT_REJECTED', 'Training Requirement Rejected'),
               ('TRAINING_MATRIX_REJECTED', 'Training Matrix Rejected')) AS v(code, name)
 WHERE NOT EXISTS (SELECT 1 FROM electronic_signature_meanings m WHERE m.code = v.code);

-- The review permission returns (V987 removed it).
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'training.requirement.review', 'Review Training Requirements', p.category, p.module_key, p.group_key,
       'Review a training requirement when named as its reviewer, and send it on for approval or reject it.', 222, TRUE
  FROM permissions p
 WHERE p.code = 'training.requirement.approve' AND NOT EXISTS (SELECT 1 FROM permissions x WHERE x.code = 'training.requirement.review');

INSERT INTO permission_sets (id, code, name, description)
SELECT gen_random_uuid(), 'TRAINING_REQUIREMENT_REVIEW', 'Training - Requirement Review', 'Reviews a training requirement when named as its reviewer.'
 WHERE NOT EXISTS (SELECT 1 FROM permission_sets WHERE code = 'TRAINING_REQUIREMENT_REVIEW');

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s JOIN permissions p ON p.code IN ('training.requirement.review', 'training.requirement.view')
 WHERE s.code = 'TRAINING_REQUIREMENT_REVIEW'
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;

-- The head of Quality Assurance reviews (owner 2026-12-13); the Quality Manager approves (already holds the approve permission).
INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id FROM roles r CROSS JOIN permission_sets s
 WHERE r.code IN ('AP_QA_MANAGER', 'TRN_QA_MANAGER') AND s.code = 'TRAINING_REQUIREMENT_REVIEW'
   AND NOT EXISTS (SELECT 1 FROM access_profile_permission_sets x WHERE x.access_profile_id = r.id AND x.permission_set_id = s.id);

-- No hard block between preparing and approving a requirement: the record itself keeps the persons apart (owner 2026-12-13).
DELETE FROM sod_constraints
 WHERE 'training.requirement.prepare' IN (permission_code_a, permission_code_b) AND 'training.requirement.approve' IN (permission_code_a, permission_code_b);

INSERT INTO training_approval_modes (step_code, designation_mode)
SELECT 'REQUIREMENT_REVIEW', 'DESIGNATED_REQUIRED'
 WHERE NOT EXISTS (SELECT 1 FROM training_approval_modes WHERE step_code = 'REQUIREMENT_REVIEW');

-- Workflow Authorization: Approve and Reject move to Pending Approval; Review and Reject act on Pending Review.
UPDATE workflow_action_policies SET from_status = 'PENDING_APPROVAL', updated_at = now(),
       description = CASE action_code WHEN 'APPROVE' THEN 'The person named to approve, who neither prepared nor reviewed the requirement, approves it and it becomes effective.'
                                      ELSE 'The person named to approve sends the requirement back to Draft with a reason.' END
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code IN ('APPROVE', 'REJECT') AND from_status = 'PENDING_REVIEW';

UPDATE workflow_action_policies SET description = 'A person who prepares requirements, in the department of the requirement, sends a draft with at least one line for review.'
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code = 'SUBMIT' AND from_status = 'DRAFT';

WITH inserted AS (
    INSERT INTO workflow_action_policies (
        id, module_key, workflow_key, object_type, action_code, from_status,
        required_permission_code, priority, active, is_system, description, relation_match_rule, created_at, updated_at, version)
    SELECT gen_random_uuid(), 'TRAINING', 'TRAINING_REQUIREMENT', 'TRAINING_REQUIREMENT', v.action_code, 'PENDING_REVIEW',
           'training.requirement.review', 100, TRUE, TRUE, v.description, 'ANY', now(), now(), 0
    FROM (VALUES
        ('REVIEW', 'The person named to review, who did not prepare the requirement, reviews it and sends it for approval.'),
        ('REJECT', 'The person named to review sends the requirement back to Draft with a reason.')
    ) AS v(action_code, description)
    WHERE NOT EXISTS (SELECT 1 FROM workflow_action_policies p WHERE p.object_type = 'TRAINING_REQUIREMENT' AND p.action_code = v.action_code
                         AND p.from_status = 'PENDING_REVIEW' AND p.document_type_id IS NULL)
    RETURNING id, required_permission_code
)
INSERT INTO workflow_action_policy_actors (id, policy_id, actor_type, actor_code, created_at)
SELECT gen_random_uuid(), i.id, 'PERMISSION', i.required_permission_code, now() FROM inserted i;

INSERT INTO workflow_action_policy_relations (id, policy_id, relation_definition_id, require_sequence, priority, active, forbidden)
SELECT gen_random_uuid(), p.id, d.id, FALSE, 100, TRUE, r.forbidden
FROM (VALUES
    ('REVIEW',  'PENDING_REVIEW',   'REVIEW_ASSIGNEE',   FALSE),
    ('REVIEW',  'PENDING_REVIEW',   'PREPARER',          TRUE),
    ('REJECT',  'PENDING_REVIEW',   'REVIEW_ASSIGNEE',   FALSE),
    ('REJECT',  'PENDING_REVIEW',   'PREPARER',          TRUE),
    ('APPROVE', 'PENDING_APPROVAL', 'REVIEWED_BY',       TRUE),
    ('REJECT',  'PENDING_APPROVAL', 'REVIEWED_BY',       TRUE)
) AS r(action_code, from_status, relation_code, forbidden)
JOIN workflow_action_policies p ON p.object_type = 'TRAINING_REQUIREMENT' AND p.action_code = r.action_code AND p.from_status = r.from_status AND p.document_type_id IS NULL
JOIN authorization_relation_definitions d ON d.code = r.relation_code AND d.resource_type = 'TRAINING_REQUIREMENT'
ON CONFLICT (policy_id, relation_definition_id) DO NOTHING;

-- The Segregation of Duties screen lists every "a different person" rule. The rule "the preparer does not approve" stays locked.
UPDATE separation_rule_catalog SET from_status = 'PENDING_APPROVAL'
 WHERE object_type = 'TRAINING_REQUIREMENT' AND action_code IN ('APPROVE', 'REJECT') AND from_status = 'PENDING_REVIEW';

INSERT INTO separation_rule_catalog (module_key, workflow_key, object_type, action_code, from_status, relation_code, description)
SELECT DISTINCT p.module_key, p.workflow_key, p.object_type, p.action_code, p.from_status, d.code, d.description
FROM workflow_action_policy_relations r
JOIN workflow_action_policies p ON p.id = r.policy_id AND p.document_type_id IS NULL
JOIN authorization_relation_definitions d ON d.id = r.relation_definition_id
WHERE r.forbidden AND p.object_type = 'TRAINING_REQUIREMENT'
  AND NOT EXISTS (SELECT 1 FROM separation_rule_catalog c WHERE c.object_type = p.object_type AND c.action_code = p.action_code
                     AND c.from_status = p.from_status AND c.relation_code = d.code);
