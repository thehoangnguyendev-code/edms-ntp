# TRAINING-SOP-ALIGNMENT-2026-12-15

Requested by the system owner on 15 December 2026, after the review in `docs/plans/RA_SOAT_PHAN_QUYEN_VA_TRAINING_THEO_SOP_2026_12_15.md`. Source: SOP.0003 v2.0.0.

## Changes

| Point | SOP.0003 | Behaviour after the change |
| --- | --- | --- |
| Contents of the annual requirement | 5.3.2 | A fourth content, "Error trends" (keyword `trend`), is reminded like the other three (V1014). The dialog text no longer lists the contents by name. |
| Trainer of a first version | 5.3.6 | The session prepared for each department proposes the head of the drafting department. Without an active head there, no trainer is proposed. Upgrades are unchanged. The organizer can change the trainer. |
| Participants | 5.3.6 | The person left out of a department list is now the trainer of that session, not always the department head. A head of a related department who does not train is a participant when on the list. |
| Changed job description | 5.3.1 | A change of the Description of a Work Position sends `training.job_description_changed` (in-app and e-mail, English and Vietnamese) once to the head of its department. Nothing is sent when the head made the change, when the department has no active head, or for a new Work Position. |

Not changed: sessions that already exist, permissions, lifecycle states, electronic signatures.

## Impact (GitNexus, upstream)

- `prepareDepartmentSessions`, `addDepartmentSession`, `insertListParticipants`: LOW.
- `TrainingJobRoleService.save`: reported UNKNOWN; its only caller by source search is `TrainingJobRoleController`.
- `detect_changes` was not run: nothing is committed, and the working tree also holds another session's changes.

## Evidence (15 December 2026)

- `TrainingSopAlignmentIntegrationTest` (5 cases, throwaway database): 3 failed before the change, all pass after it. Two cases check behaviour that must not change.
- Backend `Training*Test,Notification*Test`: 689 run, no failures; 32 errors because the copy used had no `docs/training_docs`. The two affected classes passed when rerun with that folder.
- Frontend: related Vitest 21 passed, TypeScript no-emit check without errors.
- DEV: images built from commit `9190c1a5` plus only the files of this change; Flyway 1014 applied; the four contents, the new notification event and its two Vietnamese wordings read back from the database.

## Not verified

- No screen of DEV was used: no notice was triggered or e-mail received, and no training was opened from a document.

## Limit

- The content is found by one keyword in the title of a line, so a Vietnamese title such as "Xu hướng lỗi" is not matched by `trend`. The keyword can be changed in Required Contents.

## Rollback

Images `eqms-backend:before-sop-2026-12-15` and `eqms-frontend:before-sop-2026-12-15` on the DEV computer. The inserted content can be set inactive in Required Contents.
