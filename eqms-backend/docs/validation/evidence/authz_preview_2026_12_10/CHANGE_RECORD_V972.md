# Change record: file view / preview permissions removed (V972)

- **Date:** 10/12/2026
- **Decision:** system owner, in session: whoever may see a record (detail, edit, review, approve or any other action that shows it) may
  preview its file; remove the preview permission and the similar ones. QA approval: not recorded.
- **Removed permissions:** `documents.revision.preview`, `documents.document.preview_published`, `documents.controlled_copy.view_file`,
  `documents.controlled_copy.view_evidence`, `documents.uncontrolled_copy.view_file`, `documents.uncontrolled_copy.preview_file`.
- **Now decides who reads a file:** record visibility and workflow relations only, with the lifecycle rules of `SecureFileAccessService`
  (status, portal-view policy, download refusals).
- **Not changed:** download, print, upload, edit and sync permissions.
- **Follow-up (owner decision of 10/12/2026, replaces the content restriction of 20/11/2026 for viewing only):** a person named in the flow of a
  revision who sees a controlled / uncontrolled copy record may now also view its document (an uncontrolled copy only while distributed and not
  expired). Evidence files, download, print and the e-mail link preview stay as before. Tests added to `ControlledCopyAuthorizationServiceTest` and
  `UncontrolledCopyServiceTest`, failing before the change; full run 3592 tests with 1 error (an unused stub in a new test), fixed, both classes
  rerun 23/23. The Access Profile text about copies was updated in English and Vietnamese.
- **Also changed:** the `REVISION_LIFECYCLE` report now asks for `documents.document.view`; download of the review snapshot is refused
  explicitly (it relied on the removed permission); the HDR-AUTH-001 stakeholder bypass is deleted as it has nothing left to bypass.
- **Who gains access:** holders of a profile without the removed permissions who can already see the record, e.g. `AP_DC_VIEWER` may now
  preview revisions it can see.
- **Impact analysis:** GitNexus rates the preview paths CRITICAL (many flows).
- **Evidence:** `SecureFileAccessServiceTest` and `FileViewPermissionsRemovedMigrationV972Test` failed before the change and pass after;
  authorization baseline: 2 rules and 6 permissions changed; frontend type check clean, 2600/2600 tests. Backend full run 3590 tests with 1
  failure (a row-count assertion), fixed and that class rerun (82/82).
- **Not tested:** no end-to-end run with signed-in users on DEV.
- **Rollback:** not a single statement: the permissions and their permission-set items must be re-created by a new migration and the code
  restored.
