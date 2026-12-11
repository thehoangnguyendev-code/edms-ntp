# Change record: system map for the assistant, and open points of the authorization plan (V982)

Date: 10/12/2026. Environment: DEV. Not committed. Not a GMP approval; QA and Compliance still confirm.

## 1. What changed

| ID | Change | Plan step |
|---|---|---|
| MAP | The assistant is told how the modules are connected, and can read one module's map (data kept, links, calls, lifecycle, notices, scheduled work). Worked out from the running application; `GET /assistant/system-map`, permission to use the assistant. Structure only, no record, no person. | 7, 9 |
| F1 | `/metadata/users` and `/metadata/users/paged` give the e-mail address only to the screens that show it (document person pickers, copy requests, user management, Access Profiles, workflow actor picker). Others get names, department, position. | 1, gap 1 |
| F2 | Saving a Permission Set is refused when it would give a holder both permissions of an active BLOCK rule that they do not have already. Same for the role editor's own sets. | 1, gap 3 |
| UI | Workflow Authorization has a third view, "In words": every active rule as one sentence under its status. The rule sentence now joins "one of" conditions with "or" (it said "and") names who is not allowed, calls a second permission by its name (not its code) and does not repeat the permission the rule already asks for. | 5 |
| V982 | 35 permission descriptions that only repeated the name now say what the holder does, with Vietnamese wording. Text only. | 1 |
| QB | Question bank restored as 52 questions: what the AI service is told holds the action of each, and the catalogue agrees with the server tables. | 7 |

## 2. Authorization effect

- No permission, holder, workflow rule, SoD rule or lifecycle was changed.
- F1 removes information from some people's replies; the server decides, not the screen. Search by e-mail text still works.
- F2 only adds a refusal. Conflicts people already have are left to the SoD scan.
- GitNexus: `PermissionSetService` is rated CRITICAL (import graph); the callers of the changed methods are the Permission Set screen and the role editor. New files are not indexed (UNKNOWN).

## 3. Evidence

- New tests: `AssistantSystemMapTest`, `PermissionSetSodTest` (fails without the check), `MetadataControllerTest.emailAddressesAreGivenOnlyToTheScreensThatShowThem` (failed before the change), `ActionStatusMatrix.test.tsx` (two cases, failed before), lookup and question bank tests.
- Web: 468 files, 2642 tests passed (11/12/2026).
- Backend: 3673 tests, 0 failures, 0 errors, 92 skipped (throwaway databases, 11/12/2026).

## 4. Results

Clone of the DEV database with a stand-in AI service, removed afterwards (11/12/2026):

- E-mail in `/metadata/users/paged`: administrator received 20 of 20, a trainee account 0 of 20.
- `GET /assistant/system-map`: 200 for the administrator (Training Management 11703 characters), 403 for the trainee account.
- "In words": six statuses of Document Revision, no permission code in any sentence, no sideways scrolling at 390 px, no page error.
- The stand-in AI asked for the system map of two modules and received both. A real AI service was not used.
- Found in this run and fixed before deploy: sentences showed a permission code and repeated the permission of the rule (3 tests failed first).

DEV: backend and web rebuilt, V982 applied, no ERROR line in the start log, the new address refuses a caller who is not signed in.

Also changed: one assertion pair in `Drawer.test.tsx` now waits for the effect cleanup; it failed now and then without any change to what it checks.

## 5. Not done, needs an owner or QA decision

1. Plan 5.3 advises removing four permission-pair rules that also exist per record (training matrix, report template, training requirement, training content). V964 locked three of them. Keep or remove?
2. Plan 5.4: turn the revision separation flags into rules checked at the moment of the action. Today only "approver is not the author" is.
3. Plan step 6: assign the standard Access Profiles to people.
4. Descriptions of the other permissions are not rewritten to "who does what, when"; QA should agree the wording first.
5. The question bank has not been run against a real AI service (it sends data outside and costs money).

## 6. Vietnamese wording of Security & Authorization (2026-12-11)

Display text only (`eqms/src/i18n/catalog.ts`, generated `menu-names.json` and `settings-index.json`).
No permission code, status code, policy value or API contract changed.

Terms: workflow rule = "quy tắc" (document policies keep "chính sách"); actor = "người thực hiện";
review campaign = "đợt rà soát"; segregation of duties = "phân tách nhiệm vụ"; per-document-type
override = "quy tắc riêng"; global = "áp dụng chung"; module = "phân hệ"; review snapshot =
"bản chụp rà soát"; revision = "bản sửa đổi" (not yet unified everywhere in the catalogue).
Menu "Engine Diagnostics" = "Chẩn đoán phân quyền". Names that showed in English (relations,
actions, statuses) were added. Some of these words are shared with other screens (Module, review
campaigns of the audit trail).

Evidence: `tsc --noEmit` clean; web suite 468 files, 2642 tests passed; five screens checked on an
isolated database copy; DEV rebuilt.

Not done: the terms are not approved by QA.

## 7. Owner decisions of 2026-12-11 on the plan

- D3 (approver by document level): not needed now; the DCO chooses. To be looked at again if the SOP changes.
- D4: kept. The wide view is a permission an administrator can add or take away (`PS_PRODUCTION_MANAGER` is not a system
  set); nothing is tied to the profile in code. A wide view reads only; acting still needs the name in the flow.
- D8: owner asked for an explanation; no change made.
