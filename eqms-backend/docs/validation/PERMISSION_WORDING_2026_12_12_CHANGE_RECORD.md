# Change record: permission names and descriptions (2026-12-12)

Owner request: a permission's name and description must be clear so users are not confused. Wording and one display fix only: no permission code, policy, profile or Segregation of Duties rule changes.

## What changed
- **V992** rewords 61 permissions (name and description) and removes 9 old codes that no server or screen check reads (`documents.document.manage_relations`, `documents.revision.edit_metadata`, `audittrail.module.export`, `security.users.*` x5, `settings.user.manage`). DEV already lacked them; a database built from the migrations still had them, which put two "View Users", two "Create Users" and two "Export Audit Trail" rows in the profile editor. `documents.revision.complete_training` is kept (the Complete Training rule of a migrated database still names it) and is named "(old rule)".
- Four descriptions that differed between DEV and a migrated database now carry DEV's wording.
- Eight permissions that no function checks are marked "(not used)" in their name: `documents.admin.manage_workflow_roles`, `documents.document.update_metadata`, `preferences.module.edit`, `training.admin.view`, `training.admin.requirement_templates.view`, `training.admin.quiz.view`, `training.admin.curriculums.view`, `training.assignment.manage`. They are not deleted (owner decision pending).
- Findings that made names misleading: `documents.training.manage`, `documents.training.complete` and `training.material.manage` all do the same thing (complete the training step of a revision in Document Control); `report.module.export` also covers schedules and report retention; `documents.admin.view` does not give blanket read of documents (it reviews controlled copy mismatches and reads signature records).
- Frontend: the permission screens showed a second copy of the wording kept in `config/permissions.ts`, which overrode the server text. That copy (about 900 lines), `utils/permissionDisplay.ts` and its test are deleted; the screen shows the `permissions` table text only. The search box now matches the Vietnamese words shown, and a card description is no longer cut after two lines.

## Evidence
- Impact (GitNexus): `normalizePermissionDescriptor` and `findPermissionDescriptor` LOW; `PermissionSplitExplorer` MEDIUM (9 dependants, all permission-editor screens).
- `PermissionWordingIntegrationTest` (Testcontainers, never DEV): names unique, description at least 20 characters, Vietnamese present for every name and description, nine old codes gone, exactly the eight "(not used)" marks. It failed first on a migrated database (10 extra codes, 4 differing texts), then passed. Existing permission, permission-set and referential-integrity tests: passed.
- Frontend: new tests for server wording and for Vietnamese search failed first, then passed; `src/features/security-authorization` and `src/config`: 183 passed; `tsc --noEmit` clean.
- DEV: V992 applied; 232 permissions, 232 distinct names, 8 marked "(not used)".
- Browser run on an isolated copy of DEV (dropped afterwards): permission picker with new wording; senior matrices created, filled, submitted and approved for Le Van Toan (Production Manager) and Do Anh Tuan (Quality Manager).

## Open (owner / QA)
- Delete the eight "(not used)" permissions, or give them a real use.
- Le Van Toan was filed under Quality Unit / Quality Assurance while he is Head of the Production Unit; the test moved him to Production Unit / Technology Service. A unit head has no department of his own, so a department must be chosen for him.
- A database built from the migrations still has a Complete Training rule that needs `documents.revision.complete_training`; DEV's rule needs none. Align them.
- The title "Production Manager" is also held by Cao Thi Kim (UAT), who therefore appears as a candidate for its matrix.

## Rollback
Restore the database from the backup taken before V992 and the previous build.

## Addendum 2026-12-12 — V993 (owner: "delete the 8 unused permissions")

- Deleted (with their set items and the one SoD WARN pair of `training.assignment.manage`): `preferences.module.edit`, `training.admin.view`, `training.admin.requirement_templates.view`, `training.admin.quiz.view`, `training.admin.curriculums.view`, `training.assignment.manage`. Code references removed: `menu.ts` list entry, `TrainingAdministrationPermissionTest`, catalog keys.
- **Correction:** two of the eight were wrongly marked "(not used)" in V992 and are kept: `documents.admin.manage_workflow_roles` (guards saving document rules on Segregation of Duties, `PUT /settings/document-administration`) and `documents.document.update_metadata` (shows Save / Next Step on the document details screen). Renamed "Save Document Segregation Rules" and "Save Document Details Screen".
- Open: the server checks `documents.document.configure_next_metadata` for that save while the screen button follows `update_metadata`; two permissions for one action. Needs an owner decision.
- Evidence: PermissionWordingIntegrationTest, PermissionReferentialIntegrityTest, WorkflowRolesCatalogParityTest, RecordVisibilityModeTest, SodSeedV802MigrationTest pass; tsc clean; vitest 747 pass; DEV at V993.

## Addendum 2026-12-12 (later) — V994, V995, Terminate fix

Owner decisions: (1) option B: a director (senior management position) belongs to no department; (2) Terminate Cao Thi Kim (done on DEV: Terminated, reason Other, 2026-12-12, audit USER_TERMINATED); (3) one permission for saving document details; (4) "Complete Training" rule the same on every installation.

- **V994** `training_matrices.department_id` and `training_job_roles.department_id` nullable, with CHECKs (a department is still required unless the matrix is of scope POSITION / the job role is a senior holder's). Code: `PositionDictionaryRequest.department` optional only if Senior management is ticked (`DictionaryManagementService.departmentOfPosition`); `UserManagementService.resolveDepartment` allows a blank department only for such a position in the same business unit; `TrainingMatrixService.createSeniorMatrix` no longer refuses a person without department (list uses left join, department name null-safe). Screens: Positions dialog ("No department" choice, optional marker), user forms (Employment tab, Add User) offer the department-less positions when no department is chosen, matrix detail hides the department field.
- **V995** Complete Training (REVISION, PENDING_TRAINING): required permission '' and three relations (documents.training.complete, documents.training.manage, training.material.manage) on every installation — before, a database from scratch asked for documents.revision.complete_training and documents.workspace.operate. `documents.revision.complete_training` and `documents.document.update_metadata` deleted; the Draft rule UPDATE_METADATA (never read by code) and its registry default removed; the document screen now asks `documents.document.configure_next_metadata`, the permission the server already used. Author (permissions) set held only the old one: it no longer shows Save/Next Step on the document screen, as the server refused it anyway.
- **Bug found, fixed:** `StatusActionRequest` read `date` while the screens send `terminationDate` / `suspendedUntil`: Terminate always answered "Termination Date is required", Suspend ignored its date. `@JsonAlias` added; test StatusActionRequestJsonTest.
- Evidence: PermissionWordingIntegrationTest, CompleteTrainingRuleIntegrationTest, SeniorWithoutDepartmentIntegrationTest, StatusActionRequestJsonTest, AuthorizationAppendixBaselineTest (baseline updated; it also carried earlier uncommitted training-rule changes — Assessment OBSOLETE, matrix/requirement review step), tsc clean, vitest 1271 pass; browser run on a clone: position without department (refused when not senior), Le Van Toan set to Production Unit / no department / "Giám đốc nhà máy", senior matrix created, submitted, approved (EFFECTIVE), Le Van Toan signs in and opens Training screens without 5xx.
- Open: job assignments / compliance for a person without department were not exercised (training_job_assignments.department_id stays NOT NULL); GitNexus impact of applyPosition/createPosition/WorkflowActionDefaultPolicyRegistry reports CRITICAL by transitive count (1–2 direct callers).

## Addendum 2026-12-12 (last) — senior matrices TM-QM/TM-PM on DEV, list filters

- DEV data (by the owner's request, through the screens): positions Production Manager (no department) and Quality Manager (Quality Assurance), both senior; Le Van Toan and Do Anh Tuan assigned; TM-QM (50 rows v1, 57 rows v2 from `docs/Matrix_ QM.docx`) and TM-PM (20 rows v1, 22 rows v2; the rows are an assumption, there is no source document) prepared by author.test1 and approved by approver.test1 with e-signature; v1 obsoleted by v2.
- Owner chose to grant access profiles TRN_SENIOR_MATRIX to author.test1 and TRN_QA_MANAGER to approver.test1 on DEV (still granted). Their passwords/MFA flags were changed for the run and restored.
- Matrix list: column "Department / Position", filters Matrix type (DEPARTMENT/FACTORY/POSITION) and Position, sort by coalesce(department, position). New overload `TrainingMatrixService.matrices(..., scope, positionId, ...)`; the old one delegates (GitNexus: LOW, 3 direct callers).
- `TrainingReminderScheduler.matrixReviewReminders`: `left join departments` so a senior matrix without department still gets its yearly review reminder (it was silently skipped).
- User profile header no longer shows a dangling "·" for a person without department.
- Evidence: backend suite 3729 run, 0 failures, 92 skipped (needs-seeded-data); tsc clean; vitest on training-activities, i18n, user profile pass; DEV checked by UI (scope and position filters, labels in Vietnamese).
- **Open (owner decision needed):** the compliance engine (`training_effective_requirements`, completion, impact assessment, job assignments) is department-keyed (`m.department_id = ?`). A senior matrix with no department does not reach those queries, so a department-less director is not counted in compliance/completion/impact. Not changed: needs a decision on where such a person appears (for example under their business unit).
- No automated test for the two new list filters or the reminder change (no fixture for a senior holder in the test database); checked by hand on DEV only.

## Addendum: senior management without a department (V996, DEC-TRAINING-2026-12-12-01)
- Change: migration V996 plus department fallback in matrix, compliance, completion, activity roster, required list, personnel review, reminders, retention, suspension, record delivery/export (shared `TrainingPeople` SQL).
- Risk: department-keyed filters across Training; GitNexus impact of the compliance coverage query was CRITICAL (transitive 22), accepted because every caller was changed and tested.
- Evidence: TrainingSeniorUnderQaIntegrationTest (13 tests incl. refused-without-QA-setting, migration move and no-op, mutation check of roster union); full backend suite 3728 run, 0 failures, 0 errors, 92 skipped; DEV screens (compliance, completion grid, gap list, matrix general tab).
- Open: assumptions 1 and 2 of the decision; limits listed in the decision. Not committed.

## Addendum: View Training of Senior Management (V998, DEC-TRAINING-2026-12-12-02)
- Change: new permission training.senior_status.view (+ permission set, granted to TRN_QA_MANAGER); `TrainingPeople.withoutSenior` applied to Compliance (coverage, summary, positions, gap trainings), Matrix Completion (grid, positions, cell detail) and Personnel Review (list, scope check); Personnel Review list now matches directors kept under the viewer's department.
- Risk: a list that forgets the filter leaks status; the report type and rosters are deliberately not filtered (listed in the decision).
- Evidence: 3 new tests in TrainingSeniorUnderQaIntegrationTest (grid + cell refused, compliance lists and figures, profile grant); mutation check (permission always true fails 2 tests); baseline phu-luc-b updated; full suite run; DEV at V998 with the permission held by f5.approver and approver.test1 only.
- Not done: browser check of the screens on DEV (no login available in this session). Not committed.
