# Change record — Training remaining items (2026-12-17)

Decisions: DECISION_LOG section TRAINING-REMAINING-2026-12-17 (owner chose 1A, 2 configurable, 3A, 4B, 8 A+C, 9 as proposed, 5/6/7/10 agreed).

| # | Change | Where | Evidence |
|---|---|---|---|
| 1 | Head of unit set gets `training.job_assignment.manage` | V1025, authz baseline phu-luc-b.txt | DB check on scratch copy; AuthorizationAppendixBaselineTest |
| 2 | No code: `training_settings.initial_training_days` already editable in Administration (Training Properties, Annual tab), audited | existing | code reading |
| 3 | Optional Head remarks on APD.0108; empty prints N/A; max 1000 chars | V1026, TrainingActivityService.verifySelfReading, TrainingFormExportService | unit tests, API e2e on scratch DB (stored, printed, N/A, 400 TRAINING_REMARKS_TOO_LONG, audit "Head Remarks") |
| 4 | Trainer button records Absent for everyone with an announced absence | POST /training/sessions/{id}/announced-absences | API e2e (403 without right, 200, 409 second call, audit) |
| 5 | Reminder for sessions past their date with no attendance (organizer + trainer, weekly key) | TrainingReminderScheduler, event TRAINING_ATTENDANCE_NOT_RECORDED | unit + API e2e (once per week) |
| 6/7/10 | Test cases rewritten | docs/plans/TEST_CASES_TRAINING_E2E_2026_12_15.md | doc; suspended people now in the missing list |
| 8 | Reinstating an account with a BLOCK SoD pair is refused (409); SoD scan includes Suspended | UserManagementService.reinstateUser, SodConstraintService | unit + API e2e |
| 9 | No code; QA must state the principle in writing (PENDING in Decision Log) | — | — |

Impact note: GitNexus rates verifySelfReading, reinstateUser, scanViolations CRITICAL (graph reach); edits only add a check/field.
Tests: backend full suite on isolated copy 3968 run, only failure (insert arity in TrainingActivityLockRulesTest) fixed and re-run green; FE tsc 0, vitest 514 files / 2925 tests passed.
Not done: browser screenshots of the remark box and the announced-absence button; DEV deploy; commit.
Risk to watch: item 5 also reminds for old stuck sessions — count them on DEV before deploying.
