# Change record: remove the retired "review training content" permission (2026-12-11)

## Decision
Owner (2026-12-11): the content of a training activity belongs to Training Activities, so the separate "review" is merged into it. The review step was already retired on 2026-11-23
(DEC-TRAINING-2026-11-23-08, V843); only its leftovers are removed.

## Change
- V986 deletes the permission `training.content.review`, the permission set `TRAINING_CONTENT_REVIEW` and the separation rule "Review vs Approve Training Content" (WARN).
- `TrainingExamService.get` no longer lists the removed permission among those that open the test.
- Unused translations and one line of the authorization baseline (`phu-luc-b`) removed.

## Not changed
- Signed reviews (626 on DEV), signatures, approval assignments and the Audit Trail. The retired step code stays so that they can still be described.
- The profile `TRN_CONTENT_REVIEWER` (it still reviews training requirements).
- Content approval and its permission `training.content.approve`.

## Risk
A holder of the removed permission only would lose the view of a test. On DEV the three holders keep it through other permissions. Check the same before another environment is upgraded.

## Evidence
- `ContentReviewPermissionRemovedMigrationV986Test`: failed before V986, passes after (Testcontainers database).
- Related backend tests (86 classes, 536 tests) and 12 translation tests pass. The whole suite was not run.
- GitNexus upstream impact of `TrainingExamService.get`: reported CRITICAL, marked partial (generic method name); the edit removes one permission code from a "any of" list.
- DEV upgraded to V986; rows before the change: `evidence/content_review_removal_2026_12_11/dev_before_V986.txt`.

## Rollback
Re-insert the permission (V594), the permission set and its links (V626) and the separation rule (V802).

## Open
QA/Compliance approval.
