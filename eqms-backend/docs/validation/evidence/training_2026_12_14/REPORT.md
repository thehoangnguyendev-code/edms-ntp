# Test report: training due dates, requirement copies, Matrix completion (2026-12-14)

Change record: docs/validation/TRAINING_DUE_2026_12_14_CHANGE_RECORD.md. Screens were taken on a copy of the DEV database with a separate backend and
front end. DEV runs the same code (database at V1011). Nothing is committed.

## Automated tests

| Run | Result |
|---|---|
| Frontend vitest: training activities, report, i18n | 541 of 541 passed; type check clean |
| Backend `*Training*Test,Notification*Test,Report*Test`, before the other session's title change of 11:12 | 1354 run, 0 failures, 41 skipped |
| The same after that change | 1354 run, 4 failures, 41 skipped. All four expect the long notification titles that the other session is shortening (TrainingImpactNoticesTest 2, TrainingMakeupHeadReminderTest 1, TrainingPersonnelEventServiceTest 1) |

## Screens

| File | Shows |
|---|---|
| 01 to 03 | Senior matrix before and after the due date rule (02 and 03 were taken before Matrix completion was redrawn by Work Position) |
| 04 to 08 | Quality Control before and after the rule: SOP due again, and one unchanged (same note for 05 and 06) |
| 09, 10 | Training opened from a requirement line: SOP filled in, suggested participants |
| 11 to 14 | Effective requirement, Department Head e-mail, notification, Copies Received |
| 15, 16 | Sidebar badges before and after |
| 17, 18 | Department matrix by Work Position; the people of a cell |
| 19 | Senior management: one manager's own matrix |
| 20 | Requirement: Copies Sent To Departments, Reviewers, Approvers |
| 21, 22 | Report Template: Cancel; status Effective and Obsolete |
| 23, 24 | A Department Head without the view permission: Copies Received, then the requirement of another department opened read only and confirmed (no Audit Trail tab; no request refused) |

The Word and PDF export for that head passes the access check; the file itself could not be produced on the copy, which has no file storage.
| 25, 26 | Copies Received as the Logistics head: separate columns for who and when; filtered by State "Not received" and search |
| 27 | The same head opens one of the copies |

## Later the same day: Copies Received and the heads' access

| Run | Result |
|---|---|
| Backend `TrainingPeriodicDueIntegrationTest` (11, with the new filter test), `TrainingRequirementReviewFlowTest` (6), `TrainingSeniorUnderQaIntegrationTest` (17) | 34 of 34 passed |
| Frontend type check | clean |
| Frontend vitest, training activities and i18n | the new Copies Received tests pass; 3 tests of Training Reviews (PersonnelAlertsTab, PersonnelReviewListView) failed. Those screens were being edited by another session at the time and are not part of this change |
| Walkthrough on a copy of DEV as `lannt` | menu shows My Records; three copies listed, one confirmed, filtered, one opened; no request refused |

## Remind and the warning for a department without a head

| Run | Result |
|---|---|
| Backend `AuditActionVerbTest` (6), `TrainingPeriodicDueIntegrationTest` (12), `TrainingRequirementReviewFlowTest` (6), `TrainingSeniorUnderQaIntegrationTest` (17) | 41 of 41 passed |
| Frontend vitest: copy block, Copies Received, requirement and job screens, i18n; type check | 25 of 25 passed; clean |
| Walkthrough on a copy of DEV with Logistics left without a head | warned, recorded, no Remind; head put back, Remind sent the notification and the e-mail, one sending row, Audit Trail shows Send; no request refused |

Screens 28 (warning), 29 (no head), 30 (reminded), 31 (Audit Trail).
