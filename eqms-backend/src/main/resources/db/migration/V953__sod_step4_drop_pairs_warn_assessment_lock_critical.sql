-- Step 4 of the authorization plan (owner decisions 2026-12-09).
-- D1: "Reviewer cannot also be Approver" and "Submitter cannot also be Approver" are no longer rules at Access Profile level. The same person acting twice on ONE
--     document is still prevented per record by the Document Control workflow policies; only the profile-level BLOCK on holding both permissions is dropped.
-- D10 (option B): Record versus Approve Training Assessment stays as a warning.
-- D2: every system rule that is still BLOCK and active is a GMP-critical control and is locked (a rule an admin had already switched off is not locked, so the screen can still switch it on): it cannot be switched off from the screen.
-- Rollback: re-insert the two pairs (see V837), set the assessment pair back to BLOCK, and drop the column "locked".

DELETE FROM sod_constraints
WHERE (permission_code_a = 'documents.revision.review' AND permission_code_b = 'documents.revision.approve')
   OR (permission_code_a = 'documents.revision.approve' AND permission_code_b = 'documents.revision.review')
   OR (permission_code_a = 'documents.revision.submit_review' AND permission_code_b = 'documents.revision.approve')
   OR (permission_code_a = 'documents.revision.approve' AND permission_code_b = 'documents.revision.submit_review');

UPDATE sod_constraints SET severity = 'WARN'
WHERE permission_code_a = 'training.assessment.record' AND permission_code_b = 'training.assessment.approve';

ALTER TABLE sod_constraints ADD COLUMN locked BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE sod_constraints SET locked = TRUE WHERE system = TRUE AND severity = 'BLOCK' AND active = TRUE;
