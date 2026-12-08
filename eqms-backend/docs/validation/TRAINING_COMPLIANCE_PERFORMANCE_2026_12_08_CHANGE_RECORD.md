# Change record: Training Compliance loading time (2026-12-08)

**Request (owner):** the tabs of Training Compliance feel slow to load; check and fix.

**Scope:** speed only. No rule, state, permission, API shape or database structure changed.

## Changes

| Change | File | Why |
|---|---|---|
| `SET jit = off` on every pooled connection (PERF-JIT-2026-12-08). Applies to the whole application | `src/main/resources/application.properties` | PostgreSQL spent about 800 of 807 ms compiling the all-departments coverage query |
| The open activities of the people of the grid are read once (materialized) instead of once per cell | `TrainingMatrixCompletionService.completion` | 570 of 600 ms of the grid query was a scan of all session topics for each of 946 cells |

Impact (GitNexus, upstream): `completion` LOW (controller and print).

## Evidence

- Old and new grid query on the same parameters of a DEV copy: identical rows (person, requirement row, status, last date, last revision, open activity yes/no), 53 cells with an open activity. 630 ms to 73 ms. Which activity is named when a person is on several is not ordered, before as after.
- API median times on a copy of DEV: Matrix Completion 808 to 201 ms; Summary figures, all departments 439 to 201 ms; Summary table, all departments 296 to 152 ms; other calls about unchanged (125 to 190 ms).
- Backend suite on a fresh copy: 3492 tests, 0 failed, 64 skipped. New: `DatabaseConnectionSettingsTest`.
- Not done: screens not clicked through by hand; no load test with production-size data.

## Later the same day: settings read on every request (DEC-PERF-2026-12-08-01, option A)

`system_configurations.general_config` is about 1.66 MB on DEV (appearance images and logos as data URLs), and the sign-in token filter read and parsed the whole row several times on every request, on every screen.

Changed: `SystemConfigurationRepository.findSecurityConfig` and `findMaintenanceModeJson`; `SystemConfigurationService` `isMaintenanceModeEnabled`, `getSessionTimeoutMinutes`, `getSessionMaxLifetimeHours`, `isPasswordExpiryEnabled`, `getPasswordExpiryDays`. No cache. `requireConfiguration` (CRITICAL impact) is not changed. `isMaintenanceModeEnabled` has HIGH upstream impact.

Evidence:
- `RequestPathSettingsTest` (real database, rolled back): stored forms of Maintenance Mode read as before; a change counts at once; the whole row is not loaded by these checks.
- Backend suite on a fresh copy: 3494 tests, 0 failed, 64 skipped.
- API on a copy of DEV, Maintenance Mode switched on and off, 6/6: holder of `security.maintenance.bypass` answered, another user refused with `MAINTENANCE_MODE`, sign-in calls open, off again counts without a restart.
- API median times on a copy of DEV (before any change, then after all three): Record Retention 123 to 32 ms; Work Suspensions 126 to 36; Gap List rows 152 to 74; Summary figures one department 226 to 113; Matrix Completion 808 to 131.

Still open: screens that need the whole configuration (for example `/auth/me`) still load the images; moving them out (option B) was not chosen.
