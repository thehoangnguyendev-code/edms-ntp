# Change record: review snapshot preview needs no permission (V971)

- **Date:** 10/12/2026
- **Decision:** system owner, in session: the author and the people named in the flow of a revision may open the review snapshot without
  `documents.revision.preview`. QA approval: not recorded.
- **Before:** the capability `PREVIEW_REVIEW_SNAPSHOT` asked for `documents.revision.preview` as well as the relation. `GET /revisions/{id}/preview`
  asked only for revision visibility, so the button could be hidden from a person the server would serve.
- **After:** the 4 rules (Pending Review, Pending Approval, Pending Training, Ready for Publishing) ask for no permission. Relations unchanged:
  AUTHOR or FLOW_PARTICIPANT. Holders of view-all: unchanged.
- **Not changed:** people not on the revision (revision visibility still refuses them); Draft source preview and published PDF preview; download
  (still refused); the permission `documents.revision.preview` itself.
- **Change:** migration `V971__review_snapshot_preview_needs_no_permission.sql`. No Java or UI change.
- **Evidence:** `ReviewSnapshotNeedsNoPermissionMigrationV971Test` failed before the migration and passes after; backend suite 3591 tests,
  0 failures, 92 skipped (Testcontainers database); authorization baseline Appendix A: 4 lines changed.
- **Not tested:** no end-to-end run with a signed-in reviewer who lacks the permission.
- **Rollback:** a new migration that writes `documents.revision.preview` back into the 4 rules.
