-- Decision D4: the Production Manager reads Training at level 2 (own department and records that name them). V966 gave the profile no Training permission
-- at all. View permissions only: without training.scope.all / view_all the server limits them to the person's own department.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id
FROM permission_sets s
JOIN permissions p ON p.code IN ('training.activity.view', 'training.compliance.view', 'training.job_assignment.view',
                                 'training.matrix.view', 'training.record.view', 'training.requirement.view')
WHERE s.code = 'PS_PRODUCTION_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);
