# Change record - fixes found by the Training Management end-to-end test (2026-12-15)

Template: `08_ONE_CHANGE_RECORD_TEMPLATE.md`. Evidence: `evidence/training_e2e_2026_12_15/` (RESULTS*.md, shots/) and `docs/plans/TONG_KET_TEST_TRAINING_E2E_2026_12_15.md`.
Status: built and tested on the isolated copy only (backend :5100, database `eqms_training_e2e`). Not committed, not deployed to DEV. Not a GMP approval.

| Id | What changed | Where | Invariant touched | Evidence |
|---|---|---|---|---|
| DEF-05 | Correct Attendance audit comment states the previous attendance state ("was ATTENDED"), not "was NONE" | `TrainingActivityService.attendanceCorrectionComment` | Audit text only; no lifecycle change | `TrainingAttendanceCorrectionCommentTest` (red then green); real record TRN/QA/26-2081 |
| DEF-C1-01 | Training audit details drop lines that are empty on both sides or have old = new | `TrainingStore.realChanges`, used by `auditActivity` | Audit shows real changes only (owner rule); every real change still recorded | `TrainingAuditChangesTest` 3 tests (red then green); TC-1305 re-run on real data |
| DEF-03 | The machine code of a `ResponseStatusException` follows its HTTP status: 401 UNAUTHORIZED, 403 FORBIDDEN, 404 RESOURCE_NOT_FOUND, 409 INVALID_STATE, other 4xx BAD_REQUEST. The message text is unchanged | `GlobalExceptionHandler.handleNotFound` + `codeFor` | API error contract (stable machine codes, no translated text) | `GlobalExceptionHandlerErrorBodyTest` 5 tests (red then green); live: Notify on a completed activity answers 409 INVALID_STATE |
| DEF-04 | A Pending Approval activity whose two approvers have signed shows "Approved - Ready to Notify" in the activity list. The status code and the filter stay PENDING_APPROVAL | list query adds `content_approved`; `TrainingActivityListView`, `trainingLabels`, catalog (vi) | Display only; the lifecycle is unchanged (Notify still moves it on) | `contentApproved` present on all 100 rows via API; type-check clean. Not yet seen on screen with a real approved-and-pending row |

## Impact analysis (GitNexus, upstream)
- `TrainingStore.auditActivity` (7 args): CRITICAL by name matching (67 direct callers). The change only removes noise lines from the details; the write and the signature link are unchanged.
- `TrainingActivityService` correct-attendance method: CRITICAL (54 processes). Only the comment string changes.
- `GlobalExceptionHandler.handleNotFound`: LOW (0 direct callers). No frontend file reads `RESOURCE_NOT_FOUND`; `BackupMonitoringController` has its own handler and is not affected.
- Training list query: LOW.

## Negative and regression evidence
- Regression run in a copy of the workspace: `Training*, *Notification*, *PermissionSet*, *AccessProfile*, *Sod*, GlobalExceptionHandler*, Report*, *Backup*` - 1516 tests, 0 failures, 0 errors, 41 skipped.
- Earlier run of the Training set: 840 tests, 0 failures.

## Open
- `detect_changes` must be run and kept before the commit.
- DEF-04 label not yet seen on a real row; a second place (activity detail header) is not changed because the detail screen already shows the approval steps as done.
- Decision Log: DEF-04 option "show a label, keep PENDING_APPROVAL" was my choice from the owner's "yes"; the owner may ask for another option.
- Other open decisions of the test round are listed in the summary file (items 3 to 22).

## UI round 3 (2026-12-15): "Waiting for me" tabs, assigned-to filter, menu counts

- Shared: `useWaitingForMe` (`count` undefined until the server answers, `assignedFilter`, `select`), `WaitingTabsFrame`. The old pill switch is removed.
- Screens on the tabs: Training Activities, Matrix, Job Assignments (own tab), Specimen Signatures, Legacy Evidence, Training Tests Library (new), Online Records, Revisions Owned by Me, Access Review (own tab), Audit Trail Review. Record Exports keeps one menu number for two lists, so it has the Assigned-to filter only.
- Server: `training-assessments` menu count + `waitingForMe` filter on `/training/assessments` (approver, not the maker/changer/sender of the revision; same rule as the Approve button). GitNexus reported CRITICAL for `TrainingAssessmentLibraryService.page` (name-resolution overcount, 2 direct callers); the change is additive and only active when `waitingForMe=true`.
- Per-user safety: the server caches counts per user id and clears on any write; the browser now clears the numbers when another person signs in and drops a late answer of the previous user (`navTaskCounts.test.tsx`).
- Tests: `TrainingAssessmentWaitingForMeTest` (2), `navTaskCounts.test.tsx` (tabs, locked filter, unknown count shows no number, user switch). Written after the code, not red first.
- Live (isolated stack): counts differ per user (admin 0, approver.test1 8/1/1); another user returning the pending test made the approver's tab go 1 -> 0 with no reload, and re-submitting put it back to 1.
- Not done: no tab on Record Exports; Revisions Owned by Me has no Assigned-to filter (its Author filter is already locked to the person); no commit.

## Round D1 (2026-12-16): publishing cases 0306, 0203, 0342 and the document-training cases 0202, 0207-0210

Isolated stack only (clone `eqms_training_e2e`, backend :5100, throwaway MinIO :19000). No commit.

### Environment change (clone only, not a product defect)
- New bucket `e2e-revisions` (object lock on) on the throwaway MinIO. The 3 publishing template files (cover, header, footer of "Page Template for SOP") were copied read-only from the DEV MinIO and their paths (with the new version ids) rewritten in `publishing_templates`, `publishing_template_components`, `publishing_template_versions` (rows in use). Old version history rows still point to `eqms-gmp-revisions` and are unused. No trigger had to be disabled.
- `/tmp/start_e2e.sh` now also exports `APP_ONLYOFFICE_ENABLED`, the JWT secret read from the OnlyOffice container, and the callback URL. A restart of :5100 without these made "Regenerate Preview" fail with "OnlyOffice Document Server is not configured".

### Defect D1-01 (low): step 1 of "To prepare this training" is ticked while a session has no trainer
- Found in 0202/0210: when the drafting department has no Active head, the session is created with no trainer, yet the checklist step "Add the session: topic, method, trainer and date" shows as done (struck through).
- Root cause: `stepsToDo[0].done` in `TrainingActivityDetailView.tsx` was `activity.sessions.length > 0`.
- Fix: done only when every non-cancelled session has a trainer (`trainerUserId` or `externalTrainerName`); external trainings keep the old rule (the text does not mention a trainer).
- Test first (red, then green): `eqms/src/features/training-activities/activities/__tests__/ActivityPrepareSteps.test.tsx` (2 tests: not ticked with no trainer, ticked with a trainer). Red run: 1 failed / 1 passed. After the fix the whole `src/features/training-activities` folder: 69 files, 411 tests, 0 failures. `tsc --noEmit` reports nothing.
- GitNexus impact `TrainingActivityDetailView`: reported CRITICAL (2801 impacted) because two symbols share the name; the real change is one boolean inside the component and the component is only mounted by the Training routes.

### Findings that are not defects
- The server refuses to clear the trainer of a session (`TRAINING_TRAINER_REQUIRED`), and "Notify" lists `TRAINING_TRAINER_REQUIRED` as a blocker when none exists. Screen shows "Every session needs a trainer."
- A Suspended person can be added to a planned activity: shown as "Absent (planned): Account suspended", not invited, cannot sign (decision D-SRM-6).

## Round D2 (2026-12-16): online test, supplementary topics, personnel events, record exports, forms

Isolated stack only (clone `eqms_training_e2e`, backend :5100, Vite :3112). DEV was not touched. Not an approval of any GMP decision. Evidence: `docs/validation/evidence/training_e2e_2026_12_15/RESULTS_D2.md`, `shots/TC-TR-*`, `c3files/d2_*`.

### DEF-D2-01 An expired test attempt was never marked EXPIRED (TRAINING_EXAM_ATTEMPT_USED unreachable)
- Found in TC-TR-0810. A trainee opens a test after the time (plus 60 s grace) has run out: `TrainingExamService.start` updated the attempt to `EXPIRED` and then threw `409 TRAINING_EXAM_EXPIRED`. The method is `@Transactional`, and a `ResponseStatusException` (a runtime exception) rolled the update back, so the attempt stayed `IN_PROGRESS` for ever, every later call answered `EXPIRED` again, and `TRAINING_EXAM_ATTEMPT_USED` (a second attempt without a release) could not happen.
- Fix: `@Transactional(noRollbackFor = ResponseStatusException.class)` on `start` (the only write before the refusal is the EXPIRED mark).
- Test first: `src/test/java/com/eqms/service/training/TrainingExamExpiryTest.java` (reflection check of the annotation). Red on the original file (1 failure), green after the fix (1 test, 0 failures), run in the copy `eqms-owner-choices`.
- Proof on the clone: first call after the time 409 `TRAINING_EXAM_EXPIRED` and the row is `EXPIRED`; second call 409 `TRAINING_EXAM_ATTEMPT_USED`; the trainer's release (reason required) opens attempt 2; the trainee passes it.
- GitNexus impact `TrainingExamService.start`: CRITICAL by the graph (2365 impacted through shared names), one direct caller (`TrainingExamController.start`). Behaviour changes only for the expired-attempt refusal.

### DEF-D2-02 "Requested On" of the record-export lists showed the date in UTC
- Found in TC-TR-1117/1107. The Record Exports lists (One Person, Department And Year) showed 15/12/2026 for a request made at 00:36 on 16/12/2026 (UTC+7). `day()` in `eqms/src/utils/labels/trainingLabels.ts` cut the first ten characters of the server timestamp (`2026-12-15T17:39:42Z`), the hand-cut ISO that the time-format rule forbids. 50 call sites use `day()`; those given a timestamp (created, uploaded, read-confirmed, approved, enabled...) had the same error between 17:00 and 24:00 UTC.
- Fix: `day()` formats a value that has a time and a zone through `displayDate` (zone of the site); a date-only value (`2026-12-15`) and a date-time without a zone are unchanged.
- Test first: `eqms/src/utils/labels/__tests__/trainingDay.test.ts` (5 tests). Red: evening-UTC case gave 15/12/2026 (1 failed / 4 passed); green after the fix. `src/features/training-activities`: 70 files, 416 tests, 0 failures. `tsc --noEmit`: no output.
- GitNexus impact `day` (trainingLabels.ts): CRITICAL (51 direct callers, 61 impacted). Date-only callers (scheduled, held, due dates) are unchanged by construction (tested).

### Findings that are not defects (details in RESULTS_D2.md)
- The online test is legacy by decision DEC-TRAINING-2026-11-23-09 (tests written in the system are no longer created; existing ones are still taken). Table `training_exam_questions` still exists (C3 wrote that it was dropped; it was not). Taken end to end with questions seeded on the clone: pass, fail, expiry, release, signature, audit.
- Start Training does not look at the trainer's account (TC-TR-1013): an activity Notified with a trainer who is then Suspended starts without a message. Owner question.
- Training Compliance Gap List for Quality Assurance takes about 6 s per call on the clone (`training_requirement_state` per person and row; trainee.test1 alone holds hundreds of records). Quality Control, with fewer records, answers in 0.2 s. Not changed.
- The Activity Audit Trail tab opens with the default date range of the Audit Trail (recent days), so an old activity shows few rows until the range is widened. By design.

### Clone state changed by this round
Matrix TM-QA is now v9 EFFECTIVE (adds the row "D2 Initial training for everyone"); `dcv.u1` has an open ABSENCE_RETURN event (its suspension row in `audit_logs` was backdated 7 months with the immutability triggers disabled in one transaction and enabled again); `dcv.u1`..`u3` were suspended and reinstated; the Quality Assurance head, `trainer.test1` and the APD.0117 template (1.0.5) were restored after short changes; 151 temporary users and records of a scratch department were created for TC-TR-1117 and removed again; TRN/QC/26-171 had its due date set to yesterday for one reminder run and was restored.

## Owner choices Q1-Q10 and APD.0014 (2026-12-16)

Decision: DECISION_LOG `TRAINING-OPEN-QUESTIONS-2026-12-16`. Isolated copy only; DEV not deployed, nothing committed. Not an approval of any GMP decision.

| Item | Change | Evidence |
|---|---|---|
| Q1 | Gap List keeps Suspended people, marked. The marks have their own columns (Account Status, New Employee; "No Work Position" in Work Position) | `TrainingOpenQuestionsIntegrationTest`; screenshot Q1_gap_columns |
| Q3 | None: submission without a trainer is already refused | API on the copy: 409 `TRAINING_TRAINER_REQUIRED` |
| Q4 | 10-day notice to trainers, head of the organizing unit, QA responsible | `TrainingOpenQuestionsIntegrationTest` |
| Q6 | Start Training asks a reason when a trainer account is not active (kept in the audit); Change Trainer on a notified training (V1018 policy) | same test; screenshots Q6_2, Q6_3 |
| Q7 | Test case 0128 rewritten and run again: three lines HR, QA, RELATED; 7 new employees show all three | `owner1216_0128.py`, matrix TM-QA v10 on the copy |
| Q8 | Every training download carries date and time | `TrainingDownloadNameAdviceTest`; `Training-Gap-List_16122026_0842.pdf` |
| Q10 | Gap List query computes the state once per person and required training | old and new query compared row by row: 631 rows, 0 different; 5.4 s to under 0.2 s |
| APD.0014 | Permission `training.record.approve`, profile "Trưởng phòng QA - ký APD.0014" assigned to nobody (V1018) | baselines phu-luc-a/b; matrix test |
| UI | Filter labels of the Participants tab in the system style; chip "All" translated | screenshot Q_labels_participants_vi |

Risk: GitNexus rates `TrainingComplianceService.coverage`, `TrainingActivityService.capabilities` and `startTrainingInner` CRITICAL (shared names); the gap query also feeds the Summary and the person view.

Tests: backend selection of 1250 had 1 failure (the matrix test still read the old permission), fixed in the test, then 9/9; after the query change the Training selection ran with exit 0. Frontend: 680/681, the failure is `TrainingAssessmentDetailView` which passes when run alone; after the column change compliance and i18n 31/31, `tsc` no output.

Not done: Q5 needs no change; the Suspended-trainer flow was looked at on screen, the signature itself is covered by the test only; record export download was not repeated on the copy (old files are not in its object store).

## Permission Catalog: Group and its filter (2026-12-16)

Decision: DECISION_LOG `PERMISSION-CATALOG-GROUP-2026-12-16`. V1020 sets `permissions.category` of all 231 permissions to the screen name. New read `GET /security/permissions/catalog/groups?module=` and parameter `group` of the paged catalog (same permission check as the catalog). Segregation of Duties form: the headings of its permission list now say the module (before, the screen of the first permission of the module). GitNexus rates `getPermissionCatalogPaged` CRITICAL (shared names; one direct caller, the controller).

Evidence (isolated copy, DEV not changed): `PermissionGroupNamesTest` red before V1020, then green with the filter case; backend permission, authorization, SoD, migration and notification selections exit 0; `tsc` and authorization screen tests exit 0; permission-sets tests 3/3; screenshots PERM_group_all, PERM_group_departments. Not checked on screen: the Segregation of Duties form.

On DEV 2026-12-16: V1020 applied at 10:17 by a build made outside this work; the running backend carries the new read and V1020, no ERROR line after start. DEV screens not checked (no sign-in).

## Sign-in screen: slides stay still when the first load fails (2026-12-16)

Reported by the owner. The browser stores only the first slide; when `GET /branding` failed at page open it was asked again only after 30 s, so the screen showed one picture without slide controls. Now, for branding only, a failed first load is asked again after 1 s, doubling up to the 30 s interval (`sharedPollingResource.ts`, option `firstLoadRetryMs`). GitNexus rates the helper CRITICAL (branding is read by nearly every screen); the localization use does not pass the option and behaves as before.

Evidence: `sharedPollingResource.test.ts` red then 3/3; `tsc` clean; components, auth, lib and i18n tests 633/633. Browser, branding failing for 6 s: before the fix 6 slides at second 32 (DEV), after it at second 8 (isolated copy) and 9 (DEV). DEV: frontend rebuilt alone; rollback image `eqms-frontend:before-slide-fix-2026-12-16`.
