-- The set "Training - View" grants the Training screens to read, but not the module they sit in (training.module.view), so a person given only a sample TRN_*
-- profile got "Access Denied" on every one of them. The module permission joins the set; no profile and no assignment changes.
--
-- Rollback (if needed): delete this permission from the set TRAINING_VIEW.

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s CROSS JOIN permissions p
 WHERE s.code = 'TRAINING_VIEW' AND p.code = 'training.module.view'
   AND NOT EXISTS (SELECT 1 FROM permission_set_items i WHERE i.permission_set_id = s.id AND i.permission_id = p.id);
