-- Owner decision 2026-11-30: the Document Type says which stages of the life of a document it skips. A ticked box skips the stage while the document is made and on the stepper:
--   skip_review    no Reviewer is chosen, the revision goes from Submit to the approval (or beyond)
--   skip_approval  no Approver is chosen, the revision goes on after the review (or the Submit) to Pending Training / Ready for Publishing, signed by the person who submitted
--   skip_training  no Distribution List, no impact assessment of the departments, no Training Number: the revision goes on to Ready for Publishing
-- A Record (REC) is approved outside the system (SOP.0001 5.3.1): it skips all three.
ALTER TABLE document_types ADD COLUMN IF NOT EXISTS skip_review boolean NOT NULL DEFAULT false;
ALTER TABLE document_types ADD COLUMN IF NOT EXISTS skip_approval boolean NOT NULL DEFAULT false;
ALTER TABLE document_types ADD COLUMN IF NOT EXISTS skip_training boolean NOT NULL DEFAULT false;
UPDATE document_types SET skip_review = true, skip_approval = true, skip_training = true WHERE short_code = 'REC';
