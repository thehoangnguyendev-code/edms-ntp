> **Update 2026-12-07 (DEC-REPORT-2026-12-07-01):** the owner withdrew C1. Reports are English only; every mention below of report language, `ReportText`, `report-text-vi.json`, the Vietnamese checks of `C_runs.log` and the language screens describes work that was built, tested and then removed. Evidence logs of that day are kept as history. After removal: backend `ReportSourceContractTest`, `ReportGmpNoticeTest`, the Report template tests and the navigation test pass; front end `tsc` clean, `vitest src/features/report` 165/165; DEV rebuilt (backend healthy).

# Change record: Report module phase 2 (one approval permission, QA grants, 15 new Report Types, report language)

Decision: DEC-REPORT-2026-12-06-01 (Decision Log). Plan the owner ticked: `docs/plans/KE_HOACH_HOAN_THIEN_REPORT_GIAI_DOAN_2_2026_12_06.md`. Status: built on DEV, **not committed**.

## Reason and intended outcome

The Report module did not cover every module of the product, the approval of a GMP template needed a permission nobody held, QA could not approve templates or manage retention, the default appearance wrote "TEST" and "FOR PREVIEW ONLY", a report could be made in English only, and 22 Report Types had no template (so no report could be run from them).
Intended outcome: every module has at least one source; one permission approves any template; QA holds it; a report is made in the language chosen; each source passes the same contract.

## What changed

| Area | Change |
|---|---|
| Database | V938: policies and actors of APPROVE_GMP / REJECT_GMP ask `reports.definition.approve`; the SoD row is repointed (manage vs approve); holders of `approve_gmp` get `approve`; `approve_gmp` is deleted; QA set gets view, approve, retention.manage; test stamp / watermark cleared in `report_properties`. V939: the same clearing in the inactive "Standard" appearance. Both idempotent, forward only. |
| Backend, permission | `ReportTemplateService` (`reviewPermissionFor`, `refusalOf`), `ReportTemplateRevisionService` (pending list), `WorkflowActionDefaultPolicyRegistry`, `ReportTemplateResourceAdapter` (doc), `NavigationService`, `OversightInsights`, `ReportAccessExceptionHandler` (the GMP-specific refusal is gone). |
| Backend, new types | 15 `ReportMetadataProvider` classes on a new base `ReportSourceBase` (see the Decision Log for the list). No new permission. |
| Backend, language | `ReportText` + `report-text-vi.json`; `reportLanguage` in run / schedule parameters, pinned as `language` in the snapshot; header row, filter names, GMP statement, cover and information-sheet lines follow it; the preview file follows it. |
| Frontend | Report language field in the run dialog (starts as the language of the screens) and in the schedule editor; `menu.ts` and `reportTemplates.ts` use the single permission; default stamp and watermark texts empty. |
| Tests | `ReportSourceContractTest` (contract of every type found in the code; 38 types; refusals; Vietnamese text of every label and of the fixed text), existing tests updated for the single permission. |

GitNexus upstream impact before the edits: `reviewPermissionFor` LOW (8 symbols); `ReportTemplateResourceAdapter` LOW (5; interface with 8 implementations, lower bound); `WorkflowActionDefaultPolicyRegistry` LOW (5); `ReportLayout.defaults` LOW (13). `ReportMetadataProvider` is HIGH by count (24 implementors) but only additive changes were made: nothing existing in the interface changed.

## Impact and risk

- **Permission:** anybody who held `approve_gmp` now holds `approve` (nobody did on DEV). A person who holds `approve` can now approve GMP templates too: that is the owner's decision (A1). The author and the submitter still cannot. SoD BLOCK manage vs approve keeps writer and approver apart.
- **Data exposure:** new types add new ways to read data. Each is guarded by the permission that already guards the same data, applies the same visibility as its list, and never shows identifiers, keys, tokens, checksums or storage paths (checked by the contract test and by a UUID scan of every file produced).
- **Existing reports:** unchanged apart from the header language when asked and the empty stamp / watermark defaults.
- **Not changed:** the e-signature flow, the run pipeline, row limits (10,000; Full 100,000), the audit rules.

## Verification

Isolated stack (scratch copy of the DEV database, backend :5100, Vite :3112, throwaway passwords on the copy only; storage set to local on the copy). The DEV database was not written to by the tests; DEV got V938 and V939 only through the normal start of the backend.

| Evidence (`evidence/report_phase2_2026_12_06/`) | What it shows | Result |
|---|---|---|
| `A_permissions.log` | QA lead holds approve and retention.manage; `approve_gmp` gone from the list; appearance without test texts; menu entry only for an approver | 8/8 |
| `B_templates.log` | A template is made for each of the 15 new types and the 7 that had none, sent for approval, refused to the author, approved by the QA lead with the single permission | 88/88 |
| `C_runs.log` | Every one of the 22 templates run as CSV, XLSX and PDF in English and Vietnamese: completed, downloaded, header in the language, information sheet and GMP statement in the language, no identifier in any file | 666/666 |
| `D_refusals.log` | Types not offered without their permission; a person without the type's permission cannot run it; unknown language refused (run and schedule); default language English; a schedule keeps the language | 11/11 |
| `E_gmp_approval.log` | A GMP template: author cannot approve, a person without the permission cannot, the QA lead can; the PDF statement is English and Vietnamese and names the approver | 10/10 |
| `ui_admin.log`, `ui_qa.log`, `screens/` | Edge: the 15 new types in Report Types, run dialog with the language field (Vietnamese and English), schedule editor, live PDF preview in Vietnamese, QA lead's "Pending My Approval" list | 19/19, 1/1 |
| `screens/10_output_*` | The same report in Vietnamese and in English (PDF pages as pictures, CSV head, XLSX information sheet) | saved |

Backend unit tests run after the changes: see the section "Full backend suite" below. Front end: `npx vitest run src/features/report` (all passed after one expectation was updated for `reportLanguage`); `tsc --noEmit` clean.

Exceptions found and explained:
- The DEV data holds titles, numbers and e-mail addresses with a UUID inside, written by automated tests of earlier days ("ACTTEST.<uuid>", "Baseline Idempotent Activation Test <uuid>", "<uuid>@example.test"). A report shows stored data as stored; the UUID scan therefore ignores a UUID that is part of such stored text. A UUID outside stored text was found nowhere.
- Sign-in Sessions has more than 10,000 rows on DEV: its PDF is refused (`REPORT_FORMAT_ROW_LIMIT_EXCEEDED`), by design; CSV and XLSX were produced.
- Notification Delivery requires a date range and is signed at the run: the test supplies both.
- Defects found while testing: the fixed notice of the information sheet stayed English because its Vietnamese entry did not match the full English text; fixed, and a test now compares every fixed text with the entries. The test helper for the stored-UUID set first read non-existent columns and so excluded nothing; fixed.

## Not done / open

- Column and filter names on the **screens** still show in English (the server sends English; only files follow the language). Status words in the data are not translated.
- B4d, B5, C2b/c, C4b, C5b (not asked).
- The ACTIVE appearance "QA Review Report (full)" on DEV adds a "QA REVIEW COPY" stamp and "FOR REVIEW" watermark to every report: DEV test data, kept (A4), the owner may deactivate it.
- The two Backup & Restore types (Backup Reports, Restore Records) return no rows on DEV (no backup report was received yet); the files were produced with headers only.
- Nothing is committed. The repository is shared with another session that has uncommitted work of its own (V926–V937).
- Not tested: a real DEV login by a person (no DEV password is stored); behaviour under a department / business-unit scope for the new Training types was covered by the contract test and by SQL on DEV (90 statements, 0 errors) but not with a department-scoped user.

## Rollback

Forward-only migrations. To go back: restore `reports.definition.approve_gmp` with a new migration and re-point the four policy rows and the SoD row; remove the language keys (a run without `reportLanguage` is English as before). The new types can be switched off one by one in Report Types (`enabled`), without code.

## Full backend suite

Run 2026-12-07 on the scratch copy (`./mvnw -o test`): **3464 tests, 0 failures, 19 errors, 64 skipped.** None of the errors is in the Report module:
- 18 errors: `ControlledCopyEndToEndIntegrationTest` (14) and `UncontrolledCopyValidityIntegrationTest` (4) cannot connect to Redis in `setUp` (the test run has no reachable Redis): environment, not code.
- 1 error: `DocumentReopenIntegrationTest.a_reopened_document_without_an_effective_revision_can_be_prepared_for_its_next_revision` (`LIFECYCLE_TRANSITION_NOT_ALLOWED: Revision PENDING_TRAINING -> OBSOLETED`): Document Control, an area this change does not touch; the repository also holds the uncommitted work of another session there. Not investigated, not run on the unchanged code for comparison.
