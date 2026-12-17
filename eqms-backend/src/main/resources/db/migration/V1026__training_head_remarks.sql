-- Owner decision 17/12/2026 (Decision Log, TRAINING-REMAINING-2026-12-17, item 3): the Head of unit may write a remark on the confirmation of a self-reading list (APD.0108, box Remarks).
-- The remark is its own column of the confirmation, no longer the reason typed in the signature window. Empty means the form prints N/A. Forward-only and idempotent.
ALTER TABLE training_activity_confirmations ADD COLUMN IF NOT EXISTS head_remarks TEXT NULL;
-- the view expands "c.*" when it is created, so it is rebuilt to carry the new column (the column is last, which CREATE OR REPLACE allows)
CREATE OR REPLACE VIEW training_active_confirmations AS
SELECT c.* FROM training_activity_confirmations c
 WHERE NOT EXISTS (SELECT 1 FROM training_confirmation_supersessions s WHERE s.confirmation_id = c.id);
