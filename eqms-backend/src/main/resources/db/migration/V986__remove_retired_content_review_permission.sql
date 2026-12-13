-- Owner decision 2026-12-11: the content of a training activity is approved in Training Activities only. The separate review was retired on 2026-11-23 (V843),
-- but its permission, its permission set and the separation rule between review and approval stayed and no longer do anything.
-- History is not touched: the signed reviews, their signatures, the approval assignments and the Audit Trail stay as they are.
-- The profile TRN_CONTENT_REVIEWER stays: it also reviews training requirements.
--
-- Rollback (if needed): re-insert the permission (V594), the permission set TRAINING_CONTENT_REVIEW and its links (V626) and the separation rule (V802).

DELETE FROM sod_constraints WHERE 'training.content.review' IN (permission_code_a, permission_code_b);

-- the items and the profile links of the set go with it (cascade)
DELETE FROM permission_sets WHERE code = 'TRAINING_CONTENT_REVIEW';

-- the items of the other sets that held the permission go with it (cascade)
DELETE FROM permissions WHERE code = 'training.content.review';
