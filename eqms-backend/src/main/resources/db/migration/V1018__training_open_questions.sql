-- TRAINING-OPEN-QUESTIONS-2026-12-16 (owner). Forward-only and idempotent.

-- APD.0014, box "Head of QA": approving a personal training record has a permission of its own. It is given to nobody here; the owner gives it to the Head of QA.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'training.record.approve', 'Approve Personal Training Records', p.category, p.module_key, p.group_key,
       'Approve or reject, as the Head of QA, a personal training record (APD.0014) or a yearly batch prepared by another person. Give it only to the Head of QA.', p.display_order, p.requires_audit
  FROM permissions p
 WHERE p.code = 'training.record.export' AND NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'training.record.approve');

-- A person gets a permission through an access profile: a small one for the Head of QA, assigned to nobody. It signs the records of every department, so it works on all of them.
INSERT INTO permission_sets (name, code, description, active, system)
SELECT 'Head of QA - APD.0014 signature (permissions)', 'PS_HEAD_OF_QA_SIGNATURE', 'Approve personal training records (APD.0014) of every department', true, false
 WHERE NOT EXISTS (SELECT 1 FROM permission_sets WHERE code = 'PS_HEAD_OF_QA_SIGNATURE');
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s CROSS JOIN permissions p
 WHERE s.code = 'PS_HEAD_OF_QA_SIGNATURE' AND p.code IN ('training.record.approve', 'training.scope.all')
   AND NOT EXISTS (SELECT 1 FROM permission_set_items i WHERE i.permission_set_id = s.id AND i.permission_id = p.id);
INSERT INTO roles (id, code, name, description, is_system, is_active, type)
SELECT gen_random_uuid(), 'AP_HEAD_OF_QA_SIGNATURE', 'Trưởng phòng QA - ký APD.0014', 'Trưởng phòng QA: duyệt và ký hồ sơ đào tạo cá nhân (APD.0014)', false, true, 'CUSTOM'
 WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_HEAD_OF_QA_SIGNATURE');
INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id FROM roles r CROSS JOIN permission_sets s
 WHERE r.code = 'AP_HEAD_OF_QA_SIGNATURE' AND s.code = 'PS_HEAD_OF_QA_SIGNATURE'
   AND NOT EXISTS (SELECT 1 FROM access_profile_permission_sets x WHERE x.access_profile_id = r.id AND x.permission_set_id = s.id);

UPDATE workflow_action_policy_actors a
   SET actor_code = 'training.record.approve'
  FROM workflow_action_policies p
 WHERE a.policy_id = p.id AND a.actor_type = 'PERMISSION' AND a.actor_code = 'training.record.export'
   AND p.module_key = 'TRAINING' AND p.object_type IN ('TRAINING_RECORD_EXPORT', 'TRAINING_RECORD_EXPORT_BATCH') AND p.action_code IN ('APPROVE', 'REJECT');

UPDATE workflow_action_policies
   SET required_permission_code = 'training.record.approve', updated_at = now(), version = version + 1
 WHERE module_key = 'TRAINING' AND object_type IN ('TRAINING_RECORD_EXPORT', 'TRAINING_RECORD_EXPORT_BATCH') AND action_code IN ('APPROVE', 'REJECT')
   AND required_permission_code = 'training.record.export';

-- Q6: the trainer of a notified training can be changed (only the trainer; the rest of the session stays locked, V845).
WITH inserted AS (
    INSERT INTO workflow_action_policies (id, module_key, workflow_key, object_type, action_code, from_status, required_permission_code, priority, active, is_system, description, relation_match_rule, created_at, updated_at, version)
    SELECT gen_random_uuid(), 'TRAINING', 'TRAINING_ACTIVITY', 'TRAINING_ACTIVITY', 'CHANGE_TRAINER', 'NOTIFIED', 'training.activity.organize', 100, TRUE, TRUE,
           'A person who organizes, in the department, changes the trainer of a session of a notified training, with a reason.', 'ANY', now(), now(), 0
    WHERE NOT EXISTS (SELECT 1 FROM workflow_action_policies p WHERE p.module_key = 'TRAINING' AND p.object_type = 'TRAINING_ACTIVITY' AND p.action_code = 'CHANGE_TRAINER' AND p.from_status = 'NOTIFIED')
    RETURNING id
)
INSERT INTO workflow_action_policy_actors (id, policy_id, actor_type, actor_code, created_at)
SELECT gen_random_uuid(), i.id, 'PERMISSION', 'training.activity.organize', now() FROM inserted i;
