# Change record: Audit Trail tables (All Records columns, Integrity Seals screen) (2026-12-14)

Requested by the system owner on 2026-12-14. Environment: DEV source only. DEV has not been updated.

## What changes

| Item | Change |
|---|---|
| All Records | The table is the shared data table with the Custom Column control: a person can hide, pin and reorder columns; the choice is saved for that person (table key `audittrail.records.list`). The same in the Audit Trail tab of the User Profile. |
| Integrity Seals, layout | Stat cards (seals, audit records sealed, last check, newest seal, signature) above a table with search, created date range, Custom Column (`audittrail.integrityseals.list`) and paging, as on the other list screens. |
| Integrity Seals, read API | `GET /audit-trail/integrity` also takes `search`, `dateFrom`, `dateTo`, `sortBy` (`seq`, `rows`, `created`) and `sortDirection`, and returns how many seals match for the paging. A search of up to seven digits is a seal number; any other text is looked for in the fingerprint, seal hash and key id. Days are in the site time zone (UTC+7). |
| Paging bar on a phone (all tables) | When even its shortest form does not fit, the page buttons go to a second line instead of being cut. The bar is also measured again when a late style or font makes its content wider (`useFitLevel`, also used by the breadcrumb). Checked at 1500, 768, 375 and 320 px: no button cut. |

## Invariants

- Read only. No seal, audit record, signature or check result is written or changed; no migration.
- The permission of the endpoint is unchanged.
- The figures and the result of the last check are always of every seal, never of the search result.
- Hiding a column changes the screen only, not the export.

## Evidence

- `IntegritySealServiceTest`, `IntegritySealControllerTest`: passed (16 tests), the new search, date and sort case seen failing first.
- Frontend: full test suite and type check passed (see the session result of 2026-12-14); new cases for the Custom Column, server search and sort seen failing first.
- Screens checked on a copy of the DEV database at 1500, 768 and 375 px: no sideways page scroll, no identifier (UUID) shown, no page error.
- GitNexus upstream impact of `AuditTrailView`: reported CRITICAL through the application routes; direct callers are the audit trail route and the User Profile page.

## Open

- DEV has not been updated.
