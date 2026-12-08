# Change record: removal of dead code (2026-12-08)

**Requested by:** owner, 2026-12-08 ("làm cả 4 bước"). **Branch:** `work/2026-12-08`. **QA approval:** not given by this record.

## Change
Code that nothing in the repository mentions is removed: 93 files, 2,992 lines deleted, 1 added. 13 frontend files are deleted. No dependency, database, API or configuration change is intended.

Tool: `shrink-anything` 0.1.3, run on a copy of the committed code; the result was written into the tree only for files unchanged since that commit. `docs/` was outside the copy used for the backend, so validation evidence scripts were not touched.

File list: `evidence/commit_2026_12_08/dead_code_files.txt`.

## Intended use and risk
Behaviour is meant to be unchanged. Files of regulated functions are among those edited (Document Control, Controlled Copy, Audit Trail, authentication, Training), so the risk is a symbol reached without being named (framework wiring, reflection).

## Evidence
| Check | Result |
|---|---|
| Frontend type check | clean |
| Frontend tests, after the change | 2,563 run, 0 failed |
| Frontend production build | succeeds |
| Backend tests, after the change | see "Backend result" below |
| GitNexus upstream impact of the 61 backend symbols | none has a caller outside the removed set; 7 DTO records are not resolved by GitNexus (the compiler covers them). `evidence/commit_2026_12_08/dead_code_impact_backend.txt` |
| GitNexus `detect_changes` | reports "No changes detected" for this deletion-only change although git shows 93 files, so it is **not** evidence here |

## Control methods among the removed code
Each had no caller before the change.

| Method | Where the control is enforced | Action |
|---|---|---|
| `SettingsUserController.requireAccessProfileAssign` | `AccessProfileService` (`security.access_profiles.assign`) | removed |
| `ControlledCopyAuthorizationService.requireStatusAllowedForDownload` | callers use `requireStatusAllowedForPreview`, which it only forwarded to | removed |
| `TrainingActivityService.requireOrganizer`, `requireConductor`, `lockedForOrganizer` | actions go through `lockedUnderEngine` and `access.require` | removed |
| `DocumentService.verifyRevisionChecksum` | checksum is checked at publishing; not established for every read of a source file | **kept** |

## Open
- **PENDING_DECISION (QA):** must the SHA-256 of a revision source file be verified on every read? `verifyRevisionChecksum` is never called today.
- Not exercised on screen after this change.
- The tool also lists duplicates and "needs a look" candidates; none was changed.

## Rollback
Revert the single commit that holds this change.

## Backend result
3,486 tests run, 0 failed, 0 errors, 64 skipped, on a copy of the DEV database (2026-12-08). Same counts as before the change.
