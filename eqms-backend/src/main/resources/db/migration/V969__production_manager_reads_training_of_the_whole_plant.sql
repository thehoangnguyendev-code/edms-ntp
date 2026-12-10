-- Owner decision 2026-12-10 (changes D4): the Production Manager reads Training of every department, not only the own one. Read only.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s JOIN permissions p ON p.code = 'training.scope.view_all'
WHERE s.code = 'PS_PRODUCTION_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);
