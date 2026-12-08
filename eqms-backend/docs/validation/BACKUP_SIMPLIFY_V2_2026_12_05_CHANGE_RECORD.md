# Change record: Backup & Restore simplified (server backs up, EQMS monitors; former backup module removed)

Date: 05/12/2026 · Environment: DEV only · Status: built, tested and deployed on DEV; not committed; **not approved by QA**
Basis: DEC-BACKUP-2026-12-04-01 (BR-21..BR-24), DEC-BACKUP-2026-12-05-01 · Plan: `docs/plans/THIET_KE_BACKUP_RESTORE_DON_GIAN_V2_2026_12_04.md`
Evidence: `evidence/backup_2026_12_04/` (phase A), `evidence/backup_2026_12_05/` (phase B), `evidence/backup_2026_12_05/phase_d/` (phase D)

## Reason and intended outcome
On-premise target (SAN, HA servers, two NAS). The owner asked for a simpler Backup & Restore: the server takes a nightly database and file backup and keeps WAL;
backups are kept for ever; a restore is run by IT with a script; EQMS only shows reports, raises alerts and keeps signed restore records.

## What changed
| Phase | Content |
|---|---|
| A | Server scripts `scripts/backup/infra/`, systemd units, `docker-compose.backup-job.yml`, WAL archiving of PostgreSQL to NAS1 |
| B | EQMS monitoring: V920, report intake, Backup Overview / History / Restore Records / Monitoring Settings, alerts, restore record with e-signature |
| C | Archive of the former module's data and source before removal: `backups/archive/backup-module-20261205/` (control database dump and roles, 3 main-database tables, CSV of every control table, source tar, SHA256SUMS). The control dump was restored into a scratch database and row counts matched |
| D | Removal: agent, control database, restore worker, their network, secrets and volumes; 9 controllers and their services; old screens; 17 `backup.*` permissions and their set items; 1 SoD rule; 9 notification events; report type "Backup and Restore Runs" (2 templates retired, past runs kept); 2 dashboard cards and the old backup cards; the agent's maintenance window (countdown, lock file, Super Administrator); 4 Postgres roles; old scripts, compose files and `.env` variables; migration V922 |

## Impact and risk
- GitNexus upstream impact before editing: `BackupAgentClient` HIGH (27 impacted, 25 direct), all callers inside the removed code; the other symbols LOW.
- `detect_changes` (`phase_d/D_detect_changes.log`) reports CRITICAL over 1,259 changed files. It covers all uncommitted work of every session and cannot be scoped to this change. It must be run again on the commit that carries this change.
- Regulated records kept: Audit Trail, electronic signatures, report runs and files, sent notifications, display names needed to read old history.

## Decisions taken during removal
- Owner: remove the agent's maintenance window with the agent. The Maintenance Mode switch of Configuration stays.
- Owner: delete the old DEV backup data (`C:\eqms-dev-backups`) and the volume `eqms_eqms_pg_basebackup`.
- Builder (for QA to confirm): report type "Backup and Restore Activity" is kept (it reads the Audit Trail) and now also lists restore records; the plan had both report types removed.
- Builder: `GET /system/maintenance-status` is served again by a small controller returning only the Maintenance Mode switch; without it the maintenance page could not leave by itself.
- Builder: database `eqms-database` was owned by the former role `eqms_restore_swap`; ownership returned to `eqms` before the role was dropped.

## Verification (phase D)
| Check | Result |
|---|---|
| V922 on a scratch copy, then on DEV | applied; remaining `backup.*` permissions 4, events `backup.alert` only |
| Schema before/after role cleanup (pg_dump -s) | differs only by the objects V922 drops |
| Backend suite on a scratch copy, parity test excluded | 3,326 run, 57 not passing, 64 skipped (see below) |
| Frontend `tsc`, vitest | clean; 442 files, 2,515 tests pass |
| DEV after deploy | backend healthy, no ERROR after restart, WAL archiving `failed_count` 0 |
| Screens (isolated stack, `phase_d/D_ui.log`) | 20/21; the one FAIL is a wrong expected title in the test (Audit Trail page is titled "All Records", screenshot 13 shows it open) |
| Past report runs, Maintenance Mode on/off (`phase_d/D_ui_report_maintenance.log`) | 4/6; both FAIL lines are the test reading page text while the values are in input fields; screenshots 16 and 17 show both runs |

Backend tests not passing, by recorded cause (none in removed or changed code; **not re-run against the previous source for comparison**): Redis not reachable in this run (18); department / business unit data of the DEV copy (36); `AuditObjectRegistryTest` `TRAINING_RECORD` (uncommitted Training work); `DateFormatGuardTest` `DocumentControlInsights`; `DocumentReopenIntegrationTest` lifecycle transition.

The suite ran before the last source change (`MaintenanceModeStatusController`, its permit rule). That endpoint was checked on DEV (200, anonymous) and by the Maintenance Mode walkthrough; it has no unit test.

## Not done / open
1. `C:\eqms-dev-backups` (13 GB) is **still on disk**: the tool's safety check refused the deletion; the owner deletes it by hand.
2. `backups/dev/{t1,t2-nas,agent,ledger,maintenance}` and `backups/dev-keys` (data of the former module, about 7 GB) were not part of the approved deletion and are kept.
3. DEV has no report key and no allowed sender yet, so the overview shows alerts; 10 reports wait in `backups/dev/nas1/reports/pending`.
4. Alert notices (bell and e-mail) have Vietnamese since 05/12/2026 (titleVi, messageVi, V923; 150 related unit tests, 0 failed, 7 skipped; deployed to DEV, wording checked in the database, no notice actually sent). Text typed by the backup scripts inside an alert stays as written (English). Owner decided 05/12/2026 (DEC-BACKUP-2026-12-05-02): report kept, recipients by permission (V924), a failed rehearsal may be approved and is never counted as good.
5. Real NAS paths, systemd timers on a server, and a production restore on server hardware are not tried.
6. Dashboard layouts that name removed cards stay valid; the cards are simply not drawn.
7. Downloading the file of a past "Backup and Restore Runs" run is refused because its template is retired (it was already disabled before this change).

## Rollback
Source: `source_before_removal.tar.gz`. Main database before V922: `pre_v922/eqms-database_before_V922.dump`; removed rows as CSV beside it; role definitions in `pre_v922/roles.sql` (passwords removed). Control database: `backup_control.dump` and `backup_control_roles.sql`. `pre_v922/env_before_cleanup.txt` holds secrets: the archive folder is git-ignored and must be access-controlled.

## Fix 2026-12-05: reports lost by a production restore

Defect (virtual test, evidence `evidence/backup_vtest_2026_12_05/`): reports EQMS received after the restore point were not in the restored
database, and their files stayed in `reports/sent`, so they were never sent again.

Change: `restore.sh production` asks the restored database which report ids it holds (`reports-known-after-restore.txt`, kept as evidence) and
`requeue_lost_reports` (`common.sh`) moves every other sent report back to `reports/pending`. A failure only logs a warning.

Tested: the function on its own (5 cases passed); `requeue_reports` as written in `restore.sh` against a throwaway PostgreSQL (table missing:
warning, nothing moved; one of two known: the other requeued). End to end (06/12/2026, `evidence/backup_vtest2_2026_12_06/`): two production restores on a virtual stack with the real
backend, `--time T` and nightly backup; the lost reports came back with their numbers. **Not tested:** a refused send after the restore, the real server.

Limits: a requeued report gets a new received time and may get a different BKR number. If the report key was changed after the restore point,
the restored database expects the old key and the reports wait in `pending` until the key is set again. Restore records and signatures made
after the restore point are lost like any other data of that period.
