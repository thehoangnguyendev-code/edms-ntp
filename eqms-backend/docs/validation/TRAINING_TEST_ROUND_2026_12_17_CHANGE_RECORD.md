# Change record — TRAINING-TEST-ROUND-2026-12-17

Status: built, tested, deployed on DEV. Not a GMP approval.
Decision: `governance/DECISION_LOG.md`, TRAINING-TEST-ROUND-2026-12-17. Items 3-17: `TRAINING_ITEMS_3_17_2026_12_16_CHANGE_RECORD.md`.

## Changes and root causes
| Finding | Cause | Fix |
|---|---|---|
| "Failed" beside 100% | only the last score was returned | `failedParts` returned and shown |
| English notices | `send` carried no Vietnamese text | `sendKeyed`/`sendWith` with Vietnamese |
| Reminder run 111 s | permissions computed per person per revision; periodic reminders repeated | run-scoped memo (`TrainingAccess.rememberCodes`), `once` |
| Wrong answer without Redis, after 120 s | no lock availability check; Redis timeout 60 s | 503 code; timeouts 5 s |
| Long audit action names | default branch of `mapAction` | `AuditActionVerb` rules |
| Repeated React keys | `gridCells` reused keys of fragments | key prefix |
| Generic error on long text | database error not mapped | 400 `TEXT_TOO_LONG` |
| Missing or wrong screen messages | codes not listed; first partial match used | messages added; longest match |

## Impact (GitNexus)
CRITICAL: `AuditTrailService.mapAction` (only the default branch changed), `TrainingAccess.codes` (cache only inside a reminder run), `gridCells` (keys only).

## Test evidence (16-17/12/2026)
- Backend: whole suite on a copy (Testcontainers): 3946 tests, 0 failures, 0 errors, 93 skipped (need seeded data).
- Frontend: type check without errors; 510 files, 2911 tests passed.
- Isolated copy: reminder run 111 s to 11 s; full resend of 739 candidates 66 s; Redis down gives 503 in 10 s and 200 after it returns; 1478 notices to Vietnamese users all in Vietnamese.
- Screen sweep, isolated copy: 29 screens in two languages; one finding (keys), fixed.
- Cases passed: TC-TR-0107, 0310, 0347, 0405 (comment field missing), 0712, 0713, 0911, 0904 (the account named in the case does hold `organize`), 1001, 1023 (unit test), 1413. Partly: 0715, 1411.
- For 0712/0713 the approval permission was granted on the scratch copy only and removed afterwards.

## DEV
- Backend and frontend deployed; Flyway V1022 applied. Database dump taken before; previous images tagged `before-test-round-2026-12-17`.
- 38 screens in two languages with the administrator: no API 4xx/5xx, console error, UUID or machine code. One date written inside the stored description of a permission set.
- One manual reminder run: 537 candidates, 138 sent, 0 failed, 6.6 s.
- The sweep left the administrator's interface language on Vietnamese; it was set back to English.

## Not run
TC-TR-0003, 0112, 0113, 0716, 0910, 1015, 1016, 1207, 1408, 1414 (not executed; at most read in code).
