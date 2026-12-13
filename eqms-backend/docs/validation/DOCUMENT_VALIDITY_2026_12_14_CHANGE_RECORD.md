# Change record: Valid Until, Review Date and the periodic training requirement (2026-12-14)

**Decision:** DOCUMENT-VALIDITY-2026-12-14 (Decision Log). **Plan:** docs/plans/KE_HOACH_VALID_UNTIL_REVIEW_DATE_2026_12_14.md. **State:** built on DEV sources, not committed; QA sign-off pending.

## What changes

| # | Behaviour | Where |
|---|---|---|
| 1 | Review Date is set to Valid Until when a revision takes effect (publishing, training completion, legacy import) | RevisionService |
| 2 | A review without change moves the Valid Until and expiry of the controlled copies that follow the document | DocumentValidityExtensionService |
| 3 | Expiry is processed once for each Valid Until | DocumentExpiryProcessingService, V1007 |
| 4 | Active documents with an empty Review Date get their Valid Until (**data backfill, no audit rows**) | V1007 |
| 5 | Review reminder: Document Control, Author, Co-Authors, Department Head; e-mail says the date and whether it is overdue | DocumentPeriodicReviewScheduler, V1008 |
| 6 | Change Review Date: Document Control, today..Valid Until, reason and e-signature (REVIEW_DATE_CHANGED), audited old/new | DocumentPeriodicReviewService, PUT /documents/{id}/review-date, V1010 |
| 7 | Preparing an upgrade no longer reads or requires a Review Date | DocumentService.updateActiveWorkflowConfiguration |
| 8 | Periodic requirement: month of the reviews, tick list, line keeps the review, new document lines must be effective, reminder for those left out | TrainingRequirementService, V1009 |

## Risk and impact

- GitNexus upstream: `updateActiveWorkflowConfiguration` CRITICAL (54 processes), `calculateValidUntil` CRITICAL (32 processes); owner informed before the change. Publishing LOW.
- After the backfill, documents already past their review date are reported as overdue: one notice per document per week to Document Control, Author, Co-Authors and Department Head until the review is recorded.
- Not changed: recipients of the expiry notice (every active user). Its rule labels in Notification Administration (Author, Document Control) do not describe that audience; left for a separate decision.
- The holders named by the expiry notice may include holders of copies voided by an earlier expiry of the same document.

## Evidence

Automated tests: RevisionBusinessRulesTest, DocumentValidityDatesTest, DocumentValidityExtensionServiceTest, DocumentPeriodicReviewSchedulerTest, DocumentReviewDateChangeTest, NotificationRecipientsFoundationTest, TrainingRequirementPeriodicReviewsTest. Backend wide run 2364 tests, 0 failures; frontend 616 tests, type check clean. Deployed to DEV 2026-12-14 (Flyway 1010).

**Browser checks on DEV (2026-12-14, Administrator account, no page or API errors):**

- Change 6: Review Date of SOP.10109 changed from 28/12/2026 to 18/12/2026 with e-signature.
- Change 7: next revision configuration of SOP.10555 saved with e-signature; Review Date and Valid Until stayed 14/12/2029.
- Change 8: with reviews recorded on SOP.10555 and SOP.7216, the month list counted them, the Lines tab named the two left out, and draft REQ/2026-017 saved both from the tick list.
- Change 5: Notification Administration shows the four recipient groups and the new English and Vietnamese wording.

**Open:** change 7 has no automated test (browser check only). Reminder delivery to real recipients was not observed on DEV.

**Schema:** the REVIEW_DATE_CHANGED signature meaning is in V1010 because V1008 had already been applied on DEV.

**Observed on DEV:** 92 Active documents are past their Review Date, so 997 reminder e-mails were queued for 06:55 (about 90 per Document Control account). The same repeats weekly until the reviews are recorded.

## Rollback

Code revert. V1007 to V1010 are forward-only; the backfilled review dates and the added columns stay and are harmless to the previous code.
