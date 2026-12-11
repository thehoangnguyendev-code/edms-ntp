-- Owner 2026-12-10: whoever is on a revision may read the copy in review; no separate permission. The relations (AUTHOR, FLOW_PARTICIPANT)
-- decide who that is, exactly as before. A blank permission is how a relation-only rule is written (the column is NOT NULL).
-- The server already served the PDF to these people (HDR-AUTH-001: GET /revisions/{id}/preview asks for revision visibility only);
-- this makes the capability the screens read agree with it.
UPDATE workflow_action_policies
SET required_permission_code = '',
    description = 'The author and the people named in the flow may open the review snapshot while the revision is in review. No permission is needed.',
    updated_at = now()
WHERE object_type = 'REVISION'
  AND action_code = 'PREVIEW_REVIEW_SNAPSHOT'
  AND required_permission_code = 'documents.revision.preview';
