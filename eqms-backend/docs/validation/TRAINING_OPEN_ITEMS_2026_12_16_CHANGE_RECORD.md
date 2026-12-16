# Change record: Training open items 1, 2, 18, 21, 22, 24 (2026-12-16)

**Decision:** TRAINING-OPEN-ITEMS-2026-12-16. **State:** built, checked on the isolated copy (database `eqms_training_e2e`); not on DEV, not committed. Not a GMP approval.

## Changes

| Item | Change |
| --- | --- |
| 1 | `TrainingReminderScheduler`: rows grouped per person for due-soon, make-up (organizer, head), overdue, QA list (today, late). `TrainingNotifier.path`: `TRAINING_ACTIVITY_LIST` |
| 2 | `TrainingActivityService.requireSensibleDate` at create, update, add session (and repeat), change session, postpone |
| 18 | `TrainingPropertiesView`: no clamping; message under the field; Save disabled |
| 21 | `TrainingActivityService.assessmentChanges` |
| 22 | `showIsoDay` on the audit record page, audit tab and export text |
| 24 | `TrainingSegregationException` + handler in `GlobalExceptionHandler` using `WorkflowDeniedAuditService`; audit entry in `TrainingSuspensionService` |

No database migration.

## Impact (GitNexus, upstream)

Reminder methods LOW. `recordAssessmentInner`, the session and activity entry methods CRITICAL (about 1,700–2,400 dependants). Only rejection of absurd years and audit lines were added there.

## Evidence

- New tests, each seen failing or covering new code: `TrainingReminderSummaryTest`, `TrainingDateRangeTest`, `TrainingAssessmentAuditTest`, `TrainingSegregationAuditTest`, a case in `TrainingSuspensionServiceTest`, `TrainingPropertiesView.test`, `AuditTrailDateOnly.test`.
- Backend selection (Training, Notification, Audit, Exception, Denied, Translation): 2,158 run, 0 failed, 44 skipped.
- Frontend: type check clean; 2,892 of 2,893. The one failure (`settingsIndex.test`, "Page Navigation Loading") belongs to other work in progress in the same working tree.
- Live on the copy: refused years and accepted dates; refusals and three attempts read back from the Audit Trail; reminder run with one and many trainings, and a second run adding nothing. Screenshots `FIX_*.png` in `docs/validation/evidence/training_e2e_2026_12_15/shots/`.

## Not covered

- Live refusal checked for own attendance and own assessment only; the other refusal places are covered by the shared exception, not run live.
- A range error cannot practically be produced from the calendar on screen; checked through the API.
- Reminder sentences stay English (open item 12).
