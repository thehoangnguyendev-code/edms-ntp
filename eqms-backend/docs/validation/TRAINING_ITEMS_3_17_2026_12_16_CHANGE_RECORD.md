# Change record — TRAINING-ITEMS-3-17-2026-12-16

Status: built and checked on the isolated copy. Not on DEV, not committed, not a GMP approval.
Decision: `governance/DECISION_LOG.md`, TRAINING-ITEMS-3-17-2026-12-16.

## What changed
- Backend: rules in `TrainingRules` (new), Vietnamese notice texts (`TrainingVi`, `notification-translations-vi.json`), activity, trainer exception, personnel review, reminder, notification, suspension, venue notice and job assignment services; `POST /training/job-assignments/{id}/return`.
- Database: `V1022__training_job_assignment_returned.sql`.
- Frontend: past-date warning and reason, "Return" on a job assignment, inherited exception note, "Queued" e-mail state, translated "cannot sign" note.

## Risk and negative checks (isolated copy)
- Present for a suspended person: refused (409), also by correction.
- Return of a job by another person: 403; blank reason: 400.
- Past date without a reason: refused, on add and on repeat.
- Same person added twice: refused.
- Requirement copy to a department without a Head: refused, nothing written.
- Second reminder run while one is running: `TRAINING_REMINDERS_RUNNING` (409), checked with a temporary Redis.

## Test evidence
- Frontend: type check without errors; 508 test files, 2909 tests passed.
- Backend: Training, Notification, Audit, Exception, Denied, Translation, Workflow and Authorization test selection, exit 0. The whole backend suite was not run.
- Screenshots: `validation/evidence/training_e2e_2026_12_15/shots/v317_*.png` (kept local).
- Items 5, 8, 11 and 14 were checked through the API; there is no screenshot of them.

## Open
- A test account with a job waiting has no `training.self.view`, so it can neither accept nor return.
- A Head needs both `training.job_assignment.view` and `manage` to close a transfer review.
- One manual reminder run takes about two minutes on the test data (mostly the periodic requirement reminders).
- Without Redis the reminder button answers "already running".
- After a failed checklist part, the Score column shows the last attempt (for example 100%) next to "Failed".
- Some notices are still English only.
