-- Two levels of visibility for Training (THIET_KE_HAI_MUC_NHIN_THAY_2026_12_09): a person reads their own department (and what has their name), or reads every
-- department. training.scope.view_all is the second level and is read-only; training.scope.all (read and act in every department) keeps working for its holders.
-- The matrix profiles that were proposed at level 1 for Training get the new permission: QA training, QA manager, QM, auditor, system admin.

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'training.scope.view_all', 'View Training of All Departments', 'Training Management', 'training', 'training_self',
       'Read the trainings, matrices, requirements, records and people of every department. Read-only: a step still needs a name in the flow or the own department.', 198, false
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'training.scope.view_all');

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s, permissions p
WHERE p.code = 'training.scope.view_all' AND s.code IN ('PS_QA_TRAINING', 'PS_QA_MANAGER', 'PS_QM', 'PS_AUDITOR', 'PS_SYS_ADMIN')
  AND NOT EXISTS (SELECT 1 FROM permission_set_items i WHERE i.permission_set_id = s.id AND i.permission_id = p.id);
