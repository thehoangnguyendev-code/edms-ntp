-- Owner decision 17/12/2026 (Decision Log, TRAINING-REMAINING-2026-12-17, item 1): the standard permission set of the Head of unit also holds
-- training.job_assignment.manage, so that the Head can close a transfer review and draft and sign the job assignment (SOP.0003 5.3.8, 5.3.11).
-- Only a set that still exists is changed; a set an administrator already extended is left as it is.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT ps.id, p.id
  FROM permission_sets ps
  JOIN permissions p ON p.code = 'training.job_assignment.manage'
 WHERE ps.code = 'PS_TR_HEAD'
   AND NOT EXISTS (SELECT 1 FROM permission_set_items i WHERE i.permission_set_id = ps.id AND i.permission_id = p.id);
