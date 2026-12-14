# Change record: audit numbers and names instead of identifiers in the Audit Trail (2026-12-14)

Decision: DECISION_LOG "AUDIT-NUMBER-2026-12-14" (D-1 to D-5). Environment: DEV source only. **DEV has not been updated: V1013 has run only
on copies of the DEV database and in test containers.**

## Why

A read of all 110,176 audit records on 2026-12-14 found internal identifiers (UUID) in the returned text of 270 kinds of record (kind = field, object type
and action): record ID and entity ID on the detail page, approver changes shown as status, report schedules, sessions, blocked file deletions, legal holds.

## What changes

| Item | Change |
|---|---|
| D-2 | V1013 `audit_record_numbers`: table `audit_log_numbers` (number is the primary key), sequence, backfill in creation order, insert trigger on `audit_logs`, and the same lock against change and delete as the Audit Trail. `audit_logs` itself and the integrity seals are unchanged. |
| D-2 | The number (AUD-000123) is shown on the record page and in the export files, searched by the search box, and offered as the report column "Audit Number". A search for a number ignores the date range on screen; records whose text mentions that number are also listed. |
| D-1, D-3 | Display only: list, detail, export, review items and report show the person, report schedule, file name or "user · time" of a sign-in instead of an identifier; "—" when nothing readable is left. The signature is cited by its ESIG number. Record ID, Entity ID and the identifier tooltips are removed. Export files drop the ID and Entity ID columns. |
| D-3 | Approver changes stored by the old code in the status fields show as one "Approver" row; the Status row is not repeated. |
| Writers | A legal hold and a blocked file deletion now record the file name as the object name (they recorded an identifier). |
| D-5 | The Excel export failed ("An export cell exceeds Excel's text limit") when the range held one of 89 General Configuration records written before 2026-11-17, which store whole logos as text (up to about 1.26 million characters). Display now names such a picture by type, length and SHA-256 fingerprint (`AuditDisplayText`), the same words the current writer records. The stored rows are unchanged; on a copy of the DEV database the longest shown cell of that day is 4,823 characters. |
| D-2 (owner, later the same day) | The number is also a column "Audit Number" after "No." on the Audit Trail screen and in the Audit Trail tab of every function (one shared component), and is written on each entry of the four timeline styles. |
| Owner, same day: record page | The page is one column: action and object with the audit number, the changes, the reason, the electronic signature, then "Show more" (module, object type, action, position, department, e-mail, severity, IP address, device, duration, file internals). Each fact is written once; on a phone the change table stacks by field. |
| Owner, same day: signature | The detail also returns the meaning of the signature, the signer's name and the signing time as recorded at signing (`electronic_signatures`), and the page shows them with the ESIG number. Read only. |
| Owner, same day: only what changed | The record page says whether a user, the system or someone outside did the action. "What changed" lists real changes only: the particulars a signature writes as changes from nothing (user name, meaning, signed at, status pair and so on) are not listed, since the header and the signature card say them; authentication method moved to "Show more"; empty values are not written. Under Reason the signer's own reason is shown, never "Electronic signature applied: …". Display only: the stored records and the export are unchanged. |

## Invariants

- No stored audit row is updated or deleted. Seals hash the same columns as before.
- Permissions, search scope, e-signature and what is recorded are unchanged, except the object name of the two writers above.
- The date range is lifted only for a search that is exactly one audit number; permission and scope predicates still apply.

## Impact and risk

GitNexus upstream impact of the display functions (`mapRows`, `toResponse`, `toDetailResponse`, `writeExport`, `AuditObjectCatalog.clean`) is CRITICAL:
they serve every Audit Trail reader. The owner was told before the edit. `detect-changes` on the whole working tree also reports CRITICAL; the tree holds
other uncommitted work (training copies, and a second session's page-access changes in the frontend) that is not part of this record.

## Evidence (2026-12-14)

- Backend full suite (Testcontainers, scratch copy of the sources): 3822 tests, 0 failures, 0 errors, 92 skipped. New: AuditNoIdentifierIntegrationTest.
- Frontend: type check clean; vitest 489 files, 2762 tests passed (the tree includes the second session's files).
- Copy of the DEV database: 110,176 records numbered 1 to 110,176, none without a number, none out of creation order.
- Same copy, all records read again through the API (110,178): the only identifiers left are inside the user names of test accounts (and the sign-in labels
  built from those names). They are stored data, not system identifiers.
- Excel export from the copy (one record, and one day of 748 rows): Audit Number column present, no identifier in any cell.
- D-5: new test seen failing before the fix; audit and report tests passed; on the copy, the export of 17/11/2026 (595 rows) succeeds with no picture data, and no
  cell of any of the 110,183 records is over 32,767 characters.
- Column and timeline: tests seen failing first; type check clean; vitest 2767 tests, 2766 passed, 1 GlobalSearch test timed out under load and passed alone (19 of 19).
  Screens on the copy: the list, the tab of an access profile as a table and as a timeline.
- Screens on the copy: list, search by number, four record pages and a phone width; no identifier in text or tooltips, no page error.
- Record page: new frontend tests (4) and one backend test seen failing first; Audit* backend tests passed; type check clean; vitest 490 files, 2771 tests
  passed. Screens on a copy at 1920, 1500, 1024, 768 and 375 wide, one signed and one unsigned record: no horizontal scroll, no identifier, no page error.
  GitNexus impact of `toDetailResponse` is CRITICAL (one direct caller, `getById`); only metadata entries were added. The full backend suite was not run
  again after this addition.
- After "only what changed": backend Audit* tests passed; type check clean; vitest 490 files, 2775 tests passed; a signed and a system record on a copy at
  1500, 768 and 375 wide: no horizontal scroll, no identifier, no page error.

## Not done, open

- DEV (and TEST, PROD) need the build and V1013. The migration locks `audit_logs` while it numbers the existing rows.
- The report with the new column is covered by an integration test; it was not run from the screen.
- A number taken by a rolled back transaction is not reused, so a gap does not mean a removed record (to confirm, see the Decision Log).
- The export still refuses a cell over 32,767 characters rather than cutting it. No record has one today.
- Not validated for production; QA has not approved.
