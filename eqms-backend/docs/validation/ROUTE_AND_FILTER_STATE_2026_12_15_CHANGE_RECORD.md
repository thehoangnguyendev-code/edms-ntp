# Route changes and list failures, 2026-12-15

The user requested fixes for ten reproduced UI defects. Main Layout is excluded. All implementation and test paths below are under eqms/src/features.

## Invariants

The existing actor, permission and object checks remain authoritative. A prior route's data must never supply an edit target for the current route. Only the current request may populate a filtered list. No backend endpoint, signature, audit, lifecycle transition, parent-child effect, file or generation job changes. Existing authorization errors still go through their original handlers.

## Trace

| Issues | Implementation | Regression test |
|---|---|---|
| 1 | report/scheduled/ScheduleEditorView.tsx | ReportDetailPages.test.tsx checks failed navigation, disabled Save and no create or update |
| 2, 4, 5 | security-authorization/access-review/AccessReviewCampaignDetailView.tsx | AccessReviewCampaignDetailView.facts.test.tsx checks route failure, reversed response order and failed filtering |
| 3 | report/name-formats/ReportNameFormatEditView.tsx | ReportNameFormatEditView.test.tsx checks a pending second request |
| 6, 7 | report/scheduled/ScheduledReportsView.tsx | ReportLists.test.tsx checks stale actions, rows and recovery |
| 8 | backup-monitoring/views/BackupReportDetailView.tsx | BackupReportDetailView.test.tsx checks a failed second report |
| 9 | settings/announcements/AnnouncementEditorView.tsx | AnnouncementEditorView.test.tsx checks successful navigation after a failed request |
| 10 | security-authorization/sod/SegregationOfDutiesView.tsx | SegregationOfDutiesView.test.tsx checks failure after a successful rule lookup |

## Verification

Vitest passed 253 tests across 45 files in backup monitoring, announcements, system information, dictionaries, reports, access review and SoD. Nine additional regression cases cover ten defects. TypeScript no-emit and scoped git diff --check passed.

Component tests simulate API responses in memory. No live accounts, signatures, schedule writes or campaign decisions are exercised.
