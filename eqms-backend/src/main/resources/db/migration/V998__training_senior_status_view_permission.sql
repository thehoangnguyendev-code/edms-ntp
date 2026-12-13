-- Owner decision 2026-12-12 (DEC-TRAINING-2026-12-12-02, option B): the training status of the people who hold a senior management position
-- (Quality Manager, Production Manager) is shown only to a person who holds this permission, and to the person themselves.
-- Granted to the sample profile Training - QA Manager; every other profile keeps what it had, minus these people, until an Administrator assigns it.
INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'training.senior_status.view', 'View Training of Senior Management',
       p.category, p.module_key, p.group_key,
       'Shows the training status of people in a Position marked as senior management (Compliance, Matrix Completion, Personnel Review). Without it they are left out of those lists.',
       p.display_order, FALSE
  FROM permissions p WHERE p.code = 'training.compliance.view';

INSERT INTO permission_sets (id, code, name) VALUES (gen_random_uuid(), 'TRAINING_SENIOR_STATUS_VIEW', 'Training - Senior Management Status View');
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s CROSS JOIN permissions p
 WHERE s.code = 'TRAINING_SENIOR_STATUS_VIEW' AND p.code = 'training.senior_status.view';

INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id FROM roles r CROSS JOIN permission_sets s
 WHERE r.code = 'TRN_QA_MANAGER' AND s.code = 'TRAINING_SENIOR_STATUS_VIEW'
ON CONFLICT DO NOTHING;
