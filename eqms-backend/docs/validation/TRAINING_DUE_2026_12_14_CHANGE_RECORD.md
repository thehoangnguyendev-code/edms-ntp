# Change record: training due dates, requirement copies and Matrix completion (2026-12-14)

Decision: DECISION_LOG "TRAINING-DUE-2026-12-14 — DEC-TRAINING-2026-12-14" (D-1 to D-7). Sources read: SOP.0003 (TRAINING_2.0.0), APD.0011, APD.0118,
Matrix_ QA.docx, Matrix_ QM.docx. Environment: DEV only.

## What changes

| Item | Change |
|---|---|
| D-1, D-2 | V1011 `training_due_yearly_and_periodic_requirement`: a "Yes" row is due twelve months after the last training; a "No" row is due when an approved periodic requirement of the department or the whole plant includes the SOP, and training clears it. Label "Training due again". |
| D-3 | A training opened from a requirement line has its SOP or topic filled in. |
| D-4 | Sending a copy of a requirement notifies the Department Head (in-app and e-mail, event `TRAINING_REQUIREMENT_COPY_SENT`); a department without an active head is named in the Audit Trail entry. |
| D-5, D-6 | Matrix completion: columns are Work Positions; "Senior management" shows one senior manager's matrix. Server: `positions(senior)`, `positionColumns`; senior positions, rows and holders are left out of a department matrix. |
| D-7 | Requirement screen: one card with Copies Sent To Departments, Reviewers, Approvers. "Send a Copy" is in the command row. |
| D-8 | `TrainingRequirementService.open` (screen and export) and `TrainingCopyService` (list, mine, receive) also admit a department that was sent a copy. `get` is unchanged, so the Audit Trail and every change keep their former rule (GitNexus: `get` is HIGH, 24 direct callers, for that reason it was not widened). Integration tests: head without permission reads and confirms; a reader of the receiving department reads; other departments and persons are refused. |
| Copies Received (owner request) | Sent By / Sent On / State / Received By / Received On are separate columns with date and time; the tab has search, Type, State, From department, Sent and Received date ranges, all applied by the server (`TrainingCopyService.mine` filters; they only narrow what the person may already see). GitNexus upstream impact for `mine` and `MyTrainingCopiesTab`: LOW, one caller each. |
| Remind and no-head warning (owner approved) | On a requirement's copies, a sender may press Remind on a row not yet received: the current active Department Head is told again (same notification event); the sending row is unchanged; Audit Trail `TRAINING_COPY_REMINDED` (shown as Send) with the department. Refused when already received, when the requirement is not effective, without `training.requirement.prepare` or scope, or with no active head. Send a Copy warns, without blocking, when a chosen department has no active head, and such a row reads "No Department Head". No limit on how often Remind is pressed; job assignment copies have no notification and no Remind. `AuditActionVerb` reads REMIND/REMINDED as Send (also fixes `TRAINING_READ_REMINDED`, read as View). |
| Head required to send (D-14, owner) | Replaces "Send a Copy warns without blocking": the window is a table of departments with head, username and e-mail; a department without an active head cannot be chosen and the server refuses it (`TRAINING_COPY_NO_HEAD`, all or nothing). GitNexus upstream impact for `TrainingCopyService.send`, `list` and `TrainingCopyBlock`: LOW. |
| Audit Trail of copies | A sending records the names of the departments (with the head told) instead of their number; a receipt records the department name instead of its identifier. Entries written before keep their old text. Covered by `TrainingPeriodicDueIntegrationTest`. |
| Wording and layout | Report Template commands "Cancel" and "Obsolete"; template status "Effective". The sidebar count badges in one column were built on DEV but are not committed with this record: they sit on an uncommitted change of the sidebar. |

## Invariants

- D-8 widens who reads a requirement, only through a recorded sending by someone who may send it.
- Permissions: senior matrices are offered only with `training.senior_status.view` or to the holder, within the person's department scope. No permission changed.
- Records: nothing is typed on Matrix completion; no training record is written or altered by these changes. Compliance figures change because D-1 and D-2 change
  when training is due.
- Audit and e-signature: unchanged, except the department without a head named in the copy entry.

## Evidence

- Backend: `*Training*Test,Notification*Test,Report*Test` (Testcontainers). Periodic due: TrainingPeriodicDueIntegrationTest. Senior separation:
  TrainingSeniorUnderQaIntegrationTest, including refusal without the permission.
- Frontend: vitest of training activities, report and i18n; type check.
- Screens: docs/validation/evidence/training_2026_12_14/ (taken on a copy of the DEV database; DEV runs the same build).

## Impact and risk

GitNexus upstream impact: the completion service method is reported CRITICAL because its name is shared (2 direct callers); the screens changed are LOW.

## DEV access change (not code)

On 2026-12-14, approved by the owner, the Department Heads `dainv`, `hienpt`, `hungtv`, `lannt`, `tuanna` (no access profile before) were given "Training Trainee (DEV test)" (`training.self.view`, `training.module.view`) with admin's e-signature. "Training - Employee" was assigned first and removed again: it has only `training.self.view`, which does not open the Training menu. Both steps are in the Audit Trail. TEST and PROD need their own assignment, and "Training - Employee" should be reviewed.

## Not done, open

- The D-2 rule for "Yes" rows and the two judgments under D-5/D-6 await the owner's confirmation.
- Senior matrix rows are topics without a linked document, so D-2 does not reach them.
- The printed completion list is still per person.
- Not validated for production; QA has not approved.
