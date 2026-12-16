# Frontend request handling and record identity

15 December 2026 · DEV source · requested by the system owner

## What changes

The scope covers ten reported defects in eight views. Changed components and evidence paths below are relative to `eqms/src/features`.

| Cases | View | Behaviour checked | Regression evidence |
| --- | --- | --- | --- |
| 1–3 | notifications/NotificationsView | Clear selections outside the current results, refresh once per local mutation, recover a missing page with the same filters | notifications/__tests__/NotificationsView.test.tsx |
| 4 | audit-trail/integrity/AuditTrailIntegrityView | Ignore a superseded request when updating the overview and error | audit-trail/integrity/__tests__/AuditTrailIntegrityView.test.tsx |
| 5 | report/appearance/ReportAppearanceView | Pair the selected source and its layout, block save during loading, retain the prior draft on failure | report/__tests__/ReportAppearanceView.test.tsx |
| 6–7 | documents/controlled-copies/ControlledCopiesView and documents/uncontrolled-copies/UncontrolledCopiesView | Clear obsolete rows and counts on a failed query | documents/__tests__/CopiesListFailure.test.tsx |
| 8 | security-authorization/access-profiles/views/AccessProfileDetailView | Isolate each route's draft, capabilities and assignments. Ignore late responses | security-authorization/access-profiles/views/__tests__/AccessProfileDetailView.server.test.tsx |
| 9 | security-authorization/permission-sets/PermissionSetFormView | Withhold the edit form until its source loads. Preserve the system lock on retry | security-authorization/permission-sets/__tests__/PermissionSetFormView.test.tsx |
| 10 | backup-monitoring/views/RestoreRecordDetailView | Isolate the current record and decision controls across navigation, failure and retry | backup-monitoring/__tests__/RestoreRecordDetailView.test.tsx |

## Invariants

The server still determines actor, permission, object scope and allowed actions. No change to lifecycle transitions, parent and child relationships, version checks, signatures, audit writes, integrity checks, files, checksums or background jobs. No change to Main Layout. The frontend discards obsolete responses and preserves the existing confirmation and signing paths.

## Evidence

Vitest passed 215 tests across 36 files. The run covered the eight views above, related copy controls, access profiles, permission sets, the notification dock and shared server table tests. The tests simulate delayed replies, failed requests, retry, selection changes and navigation using mocked APIs. The Access Profile regression also checks one signature request and retention of assigned IDs outside the visible page.

TypeScript completed with no errors. ESLint reported no errors in the changed frontend files. Git diff whitespace checks passed.

## Open

No live browser, server or deployment verification was performed. The referenced change record template and system evidence conventions were absent in this checkout. This record follows the structure of the 14 December audit screens change record.
