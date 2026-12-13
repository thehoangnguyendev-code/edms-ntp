-- REVIEW-SNAPSHOT-STUCK-2026-12-13: submitting a revision no longer makes a review PDF (reviewers open the working file), so nothing can finish a request left in
-- GENERATING (one was lost before the save was guarded on 2026-09-28). It showed the revision as still being prepared and kept a monitoring alert open.
UPDATE document_revisions SET snapshot_status = NULL, snapshot_request_id = NULL WHERE snapshot_status = 'GENERATING';
