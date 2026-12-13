# Change record: training matrix and requirement — three statuses, preparer only, senior position matrices (2026-12-11)

## Decision
Owner (2026-12-11). Plan: `docs/plans/KE_HOACH_MA_TRAN_YEU_CAU_DAO_TAO_QUYEN_2026_12_11.md`.
1. Draft → Pending Review → Effective; a matrix also Obsoleted. One approval step; the separate review is retired.
2. Who may prepare and who may approve follows the permissions given to a person, not a job title.
3. Only the person who prepared a draft may change and send it. Training Administration hands it to another preparer, with a reason.
4. The Quality Manager and the Production Manager each have a matrix of their own.
5. The matrix of the QA department works like any other.

## Change
- **V987** statuses, constraints, guard functions; records waiting for a reviewer return to Draft; Pending Approval → Pending Review; Approved → Effective. Workflow Authorization: Review removed, Approve and Reject act on Pending Review, policy descriptions updated. Permission `training.requirement.review` and its set removed. Separation rule catalogue moved with the policies (the lock "preparer does not approve" stays).
- **V988** table `training_preparer_transfers`; Submit needs the relation PREPARER.
- **V989** matrix scope POSITION, permission `training.matrix.manage_senior`, set `TRAINING_MATRIX_SENIOR_PREPARE`, access profile `TRN_SENIOR_MATRIX` (no members), effective-requirements view reads position matrices. Open department drafts lose the senior management ticks (see below).
- **V990** the set "Training - View" also holds `training.module.view`: a person given only a sample `TRN_*` profile got "Access Denied" on every Training screen (found in the browser run). The V461 backfill test excludes this reading-only set from the administration permission.
- Server: matrix, requirement, completion, impact, job assignment, job role, reminder and copy services; the two authorization adapters; transfer endpoints; `/training/positions/page?seniorWithoutMatrix`.
- Screens: statuses, approver dialog, Transfer Preparer, "Prepared By", New Senior Position Matrix, Action Matrix and Simulator, job role wording, Vietnamese.

## Rules worth knowing
- A department matrix no longer has senior management columns. Effective and obsoleted versions keep the cells they were approved with.
- A person holding a senior position keeps the topics approved for it in the old department version until the position has an effective matrix of its own.
- Open department **drafts** lose their senior ticks at upgrade so that nothing the preparer cannot see is sent for approval. A row that had only those ticks leaves the draft. The effective version is not touched, so no approved requirement is lost.

## Not changed
Signatures, completed approval assignments and the Audit Trail. The 3 locked pair rules.

## Risk
- A user who only held the removed review permission can no longer act on requirements.
- The sample profile `TRN_CONTENT_REVIEWER` no longer carries a review set.
- Approving matrices of other departments (including position matrices) needs the all-departments scope.

## Evidence
- Testcontainers (never DEV): 1179 related backend tests; one failed (a requirement could not be sent after it became effective: `TrainingCopyService` still compared with APPROVED), fixed, and the lifecycle and copy tests were run again and passed. New tests `TrainingPreparerOnlyIntegrationTest`, `TrainingSeniorMatrixIntegrationTest`; updated `TrainingDraftToEffectiveIntegrationTest`, `TrainingPolicyAdaptersTest`, authorization baselines `phu-luc-a`, `phu-luc-b` (reviewed diff).
- Frontend: type check clean; 118 test files, 625 tests passed.

- DEV rows before the upgrade: `evidence/matrix_requirement_authz_2026_12_11/dev_before_V987.txt`.

## Amendment (same day): the senior management matrix is of a person (V991)
Owner (2026-12-11): the Quality Manager and Production Manager are job titles of the Positions dictionary, not Work Positions; the matrix is made for the person who holds the title, a new holder gets a new matrix, and it has no Work Position columns. Plan: `docs/plans/KE_HOACH_MA_TRAN_NHAN_SU_CAP_CAO_THEO_NGUOI_2026_12_11.md`. This replaces the senior Work Position design of V989.

- **V991** `positions.senior_management`; `training_job_roles.hr_position_id`, `holder_user_id` (one hidden row per title and person); source `SENIOR_MATRIX` of `training_person_positions`; `training_matrix_rows.training_method`; senior Work Positions without a matrix or holder are switched off.
- Server: create from `personId`, `GET /training/matrices/senior-candidates`, submit and approve refuse a person who no longer holds the title, approval writes the holder link and obsoletes the former holder's matrix of the same title, a renamed senior title is written on the holders' accounts, hidden rows are absent from the Work Position and job assignment screens. `seniorWithoutMatrix` and the Work Position senior flag in requests are removed.
- Screens: one "New Matrix" window (department or senior management), list view for the person's matrix, "Senior management" tick box in the Positions dictionary, tick box removed from Work Positions.
- Impact: GitNexus reports CRITICAL for `DictionaryManagementService.applyPosition` through transitive callers (direct callers: create and update Position; the change adds one flag). The analysis was run after that edit, not before.
- Open (QA): while a title has no new holder with an effective matrix, the former holder's requirements stay.

### Verification (V991)
- Tests on Testcontainers, never DEV. `TrainingSeniorMatrixIntegrationTest` has 8 tests; the check for opening an obsoleted matrix failed first, then passed.
- Full backend suite: 3698 tests, 0 failures, 92 skipped. This run was before the `lastVersionId` fix; after it, the Training, DictionaryManagement and Authorization tests: 718, 0 failures.
- Frontend: full run 2660 of 2661 (`SearchDropdown` Enter test is flaky and passes alone); folders affected by the last change: 886 passed; `tsc --noEmit` clean.
- Browser run on an isolated copy of DEV: title ticked, matrix created, filled, submitted and approved with e-signatures; title moved to a second person, their matrix prefilled and approved; the first matrix became Obsoleted and its holder link closed.
- DEV: V991 applied after a database backup; backend healthy.
- Not verified: APD.0011 export end to end. It returned 404 on the isolated copy for a department matrix too (probably because MinIO was off there; not confirmed). The print layout of a one-person matrix is covered by a unit test only.
- Seen, not investigated: warnings "Task count of training-document-impact-assessment could not be read" on the isolated copy.

### Screen of the person's matrix (owner 2026-12-11, after the QM matrix `docs/Matrix_ QM.docx`)
The separate list screen is removed. The person's matrix uses the department table with these differences: one Work Position column (the person) with fixed ticks, one list numbered through without group headings, no "All employees", training unit or Work Position filter, no group choice when content is added. "Training Method" is no longer shown or set on this screen; the V991 column and API field remain, unused by the screen. The server, the data and the APD.0011 print are unchanged.
- Impact: `TrainingMatrixGrid` upstream LOW (one caller, the version view).
- Tests: two new grid tests failed first, then passed; `src/features/training-activities` 365 passed; `tsc --noEmit` clean.
- Browser run on an isolated copy of DEV: matrix created for a Quality Manager, 15 example rows (seeded in the copy), one annual flag changed, saved and reloaded; no page error. The approved (read-only) view was not re-run in the browser.

## Rollback
Restore the database from the backup taken before the upgrade, and the previous build.

## Open (QA / Compliance)
- APD.0118 still has the "QA manager reviews" signature box: it prints blank.
- SOP.0003 should state one approval step for the matrix and the requirement.
