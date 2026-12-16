# Training, notification editors and server search — 2026-12-15

## Scope and invariants

The user requested fixes for twelve reproduced frontend defects and excluded Main Layout.
The server remains authoritative for identity, object visibility, permissions, lifecycle, attempts, electronic signatures, audit, and delivery.
No API, schema, parent or child record, file, checksum, generation job or notification rule changes.
The current route identifies the active record. A previous page cannot populate that record's fields or actions.
Remote search retains the configured delay (300 ms by default). Search responses do not change the controlled value.

## Risks and controls

GitNexus reported critical impact for Select and MultiSelect. Preserve local filtering, selected labels, disabled state and Select All.
Use per-record React keys for the Training views and notification editors, including the notification channel.
Key the activity overview and its exam questions separately so the old activity is absent while a new overview loads.
Invalidate search callbacks on query changes, close and unmount. Treat an empty server response as an empty list.

## Regression evidence

| Issues | Source | Tests |
|---|---|---|
| 1–2 | TrainingMyParticipationView, TrainingExamView | TrainingMyParticipationView.test.tsx delivers an earlier reading or open attempt last |
| 3–5 | PersonnelReviewDetailView, TrainingSpecimenDetailView, TrainingAssessmentDetailView | Corresponding view tests deliver the previous record after the new record |
| 6 | TrainingActivityDetailView, TrainingExamBlock | ActivityStartTraining.test.tsx checks pending navigation and TrainingExamBlock.test.tsx reverses question responses |
| 7–8 | NotificationEventView, EmailMessageEditView | NotificationEventView.test.tsx and listsAndDesign.test.tsx reverse event and message responses |
| 9–12 | Select, MultiSelect, useRemoteOptions | Select.searchDebounce.test.tsx checks late success, stale failure after reopening, empty results, retained labels and reset |

Services are mocked. No real submission, signature, template update or email delivery is performed.
The expanded frontend Vitest run passed 666 tests across 94 files, including 16 new regression cases. The test environment reported that window.scrollTo is unavailable. Browser scrolling was not verified.
Rollback by reverting the scoped frontend and test changes together. No data migration is required.
