# TRAINING-OWNER-CHOICES-2026-12-15

Requested by the system owner on 15 December 2026. Decisions: `governance/DECISION_LOG.md`, section TRAINING-OWNER-CHOICES-2026-12-15. Source: SOP.0003 v2.0.0. This record is not a GMP approval.

## Changes

| Decision | SOP.0003 | Behaviour after the change |
| --- | --- | --- |
| D-1 | 5.3 | New blocking rule, question bank writing against approval (V1016, can be switched off by an administrator, e-signed and audited). A Permission Set holding both sides of a blocking rule cannot be saved. |
| D-3 | 5.3.6 | A requirement line is not moved when its training has sessions and all of them were held before the end of the registered month. |
| D-4 | 5.1 | Trainer: GMP, trained on the topic, and involved in the document, head of a department, or holder of `training.trainer.qualified`. An approved exception still lets the session go ahead. |
| D-5 | not in the SOP | `training_settings.retraining_limit` (0–10, default 2). More failed attempts than that, in one training and its supplementary trainings, notify the head of the person's department and the head of the QA department (`training.retraining_limit_passed`). |
| D-6 | 5.3.4 | Confirming the list is refused without a reason when people the matrix asks for, who are not up to date, are not on it (`TRAINING_LIST_MISSING_REASON_REQUIRED`). Names and reason go to the Audit Trail. Not asked for supplementary trainings. |

Also fixed: a failed assessment in a session without topics stopped with a null pointer error (`TrainingSuspensionService.raise`).

## Fixes after the independent cross-check (Agent 1, 15 December 2026)

| Finding | Fix |
| --- | --- |
| Q6 list missed new revisions and periodic training | People not trained on the revision taught (or later) are listed; a periodic training lists everybody the matrix names; a retraining has no list. Being on the list, or training, is judged per topic. Names in the Audit Trail are no longer cut. |
| Access Profile gave its holders both sides | Adding a Permission Set to a profile, or switching a profile on, is refused when a holder would get a blocked pair. |
| Trainer checked only when participants are told | Also checked before the activity is sent for approval. |
| Retraining count added up different topics | Counted per topic. The head is found by the department named on the account. |
| APD.0024: "QM", "QP", "Trưởng…" not recognised | Pattern corrected. |
| APD.0117: a retraining printed as unplanned | Printed as "Đào tạo lại / Retraining". |
| APD.0011: the preparer's signature not printed | Printed before the approvers'. |
| A second assessment did not keep the old result in the Audit Trail | Old score and result recorded. No dedicated test. |

Evidence: the new tests failed before the fixes and pass after them; the related backend tests, 818 run, 0 failures, 0 errors, 7 skipped.

Second round of the cross-check: two more ways to give an Access Profile holder both sides (switching a profile on through its basic edit; adding both sides in one save) are closed, and the Vietnamese role wording is "Trưởng bộ phận" as in SOP.0003 5.1. After it: 819 run, 0 failures; frontend 146 files, 889 tests, no TypeScript error. Deployed to DEV the same day, backend healthy.

Known limit: an account that is not Active is not checked when its profile changes, nor again when it is reactivated.

## Second round: Q7–Q12 (15 December 2026)

| Decision | SOP.0003 | Behaviour after the change |
| --- | --- | --- |
| D-7 | 5.3.8, APD.0024 | Export and paper print of a job assignment made by exception print the approver and reason in place of the matrix sentence. A draft with incomplete training and no approved exception answers `TRAINING_MATRIX_INCOMPLETE`. |
| D-8 | 5.3.5 | No change. |
| D-9 | 5.3.4 | `missingFromList`: whole plant when the organizer is the QA department of Training Properties (else department code QA); otherwise the organizer's own people. |
| D-10 | 5.3.6 | The month move also happens when a reader of a self-reading session has not confirmed, or confirmed after the month. |
| D-11 | 5.3.7, APD.0009 | A make-up for absence ticks the box of the original training; APD.0117 names it "Đào tạo bù". Only a failed person's training is "Đào tạo lại". |
| D-12 | 5.3.4, APD.0117 | "Execution date" is blank until the session is held. |

Files already made (assessment forms written into an activity before this change, exports already downloaded) are not rewritten.

Cross-check of the second round (Agent 1, read-only on my side; Agent 1 wrote Q11, Q12 and the guide, I cross-checked them): the retraining count of Q5 did not add up the failures of a supplementary training whose topic is named "Supplementary training: ..." - fixed, also for a session with several topics (tests `failuresOfTheOriginalAndOfItsSupplementaryTrainingsAddUp`, `failuresAddUpWhenTheSessionHasSeveralTopics`, red before, green after). A reader who is only named (NAME_ONLY) no longer keeps a self-reading from counting as held (D-10). Q11 also sets the box per person on the paper copies of a supplementary activity (a failed person: retraining; an absent one: the box of the original training) and prints "Đào tạo lại và đào tạo bù" when one activity holds both - this goes slightly beyond the decision and is the reading of the author.

Third round (owner "làm theo khuyến nghị", 15/12/2026): C1 `training_topic_key` ignores the prefix "Supplementary training: " (V1017; one function, no records rewritten; DEV preview: no requirement changes state today, the 14 prefixed records are RUN24 test data; it also reaches matrix completion, personnel review, trainer check and the compliance finder, which compare topics with the same function). C3 the list of missing people is plant-wide when the organizer is the QA or HR department of Training Properties or a session has the training unit HR or QA. C4 only a trainee who is not absent and has no planned absence keeps a self-reading from counting as held. C2 was already fixed (joined key of the whole session); the owner's "keep as is or another way" was not taken as a request to undo it; the other way, storing the parent session on the child session, needs a migration and was not chosen. Cross-check of the third round (Agent 1, read only): C4 sound; fixed after it: (a) C3 was one flag for the whole activity, now per session; (b) the prefix-free key made supplementary sessions match by topic name in Training Compliance "planned trainings" and in suggested participants, now excluded (a supplementary training is for chosen people); (c) `copySession` wrote one joined topic "Supplementary training: A; B", whose record would match neither requirement, now one row per topic (older joined sessions still count through the joined key in the retraining count). Tests `theCompanyUnitOfOneSessionDoesNotWidenTheOtherSessions`, `aSupplementarySessionIsNotOfferedAsAPlaceToOtherPeopleOfTheTopic`, `aSupplementarySessionKeepsOneTopicForEachTopicOfTheOriginalSession` (red before, green after). Backend related tests 839 run, 0 failures, 7 skipped; DEV rebuilt, healthy; rollback image `eqms-backend:before-c-crosscheck-2026-12-15`. Records already written for a multi-topic supplementary session keep their joined topic and still do not match a single-topic requirement (none on DEV).
Tests: `aPassedSupplementaryTrainingCountsForARequirementThatIsOnlyATopicName`, `aTrainingOfTheCompanyUnitsLooksAtTheWholePlant`, `onlyATraineeWhoHasNotReadAndIsNotAbsentKeepsASelfReadingFromCounting` (red before, green after). Backend Training tests 836 run, 0 failures. DEV: Flyway 1017, backend healthy. Rollback image `eqms-backend:before-c1-c4-2026-12-15`; V1017 can stay when the image is rolled back.

Evidence: backend related tests 833 run, 0 failures, 0 errors, 7 skipped. DEV: backend rebuilt and restarted on 15/12/2026, healthy, 0 restarts, no ERROR in the log, Flyway still 1016. Rollback image: `eqms-backend:before-q7-q12-2026-12-15`. Nothing was clicked through on screen.

## Impact (GitNexus, upstream)

- `linesMovedToNextMonth`, `TrainingSettingsService`: LOW.
- `confirmListInner`, `recordAssessmentInner`, `createManagedSet`: reported CRITICAL with about 1,700 symbols; the direct callers found in source are one or two, the figure looks like name matching.
- `detect_changes` was not run: nothing is committed, and the working tree also holds another session's changes.

## Evidence (15 December 2026, throwaway database)

- `TrainingOwnerChoicesIntegrationTest` and `TrainingTrainerServiceTest`: failing before the change, passing after it.
- Backend Training, notification, permission set, access profile, separation of duties and role setup tests: 808 run, 0 failures, 0 errors, 7 skipped.
- Frontend: TypeScript no-emit check without errors; 147 test files, 897 tests passed (training, settings, signature window, translations).

- DEV (15/12/2026 11:26): images built from the working tree (which equalled the running build plus this change); Flyway 1016 applied; the new rule, the setting (2) and the two Vietnamese wordings of the notice read back; backend healthy, frontend answers on localhost:3000. No permission was taken from any account.

## Not verified

- No screen of DEV was used.

## Limits

- D-3: a training with only some sessions held in the month is still moved.
- D-5: every failed attempt counts, including a second attempt of the same session.
- D-6: the reason asked is the reason of the electronic signature.

## Rollback

Images `eqms-backend:before-choices-2026-12-15` and `eqms-frontend:before-choices-2026-12-15` on the DEV computer. The new rule can be switched off in Segregation of Duties; `retraining_limit` can be left unused.
