# Change record: database look-up and list indexes (2026-12-01)

- **Requested by the owner:** speed up search and data handling; measure first, then change.
- **Risk:** low. Indexes and statistics only; no data, constraint, query text or result changes.
- **Measured on DEV (before):** 212 tables never analysed (row counts held by the planner far below the real ones, e.g. `audit_logs` 6,372 against 103,653); `lower(username)` / `lower(email)` look-up 12.7 ms through the trigram index (app_users read by sequential scan 82,525 times); Audit Trail list `ORDER BY created_at DESC LIMIT 20` 61 ms by sequential scan of 103,653 rows; e-mail outbox `status='UNKNOWN'` metric read the whole table every few seconds.
- **Changed:**
  1. `ANALYZE` of the whole DEV database (run by hand, 5 seconds, no lock). After it alone the look-up fell to 1.1 ms; the Audit Trail list stayed at 51 ms.
  2. Migration V909: `idx_app_users_username_lower`, `idx_app_users_email_lower`, `idx_audit_logs_created_at` (`created_at DESC`), `idx_notification_email_outbox_unknown` (partial, `status = 'UNKNOWN'`), then `ANALYZE` of the three tables. Plain `CREATE INDEX IF NOT EXISTS`, as V838 (Flyway runs one transaction; tables are small on DEV).
- **After (DEV, EXPLAIN ANALYZE):** user name look-up 0.18 ms, e-mail look-up 0.18 ms, Audit Trail list 0.16 ms, UNKNOWN count 0.13 ms (index only scan).
- **Verification:** backend rebuilt and started; Flyway version 909 applied, success; backend healthy, no ERROR in the log since the start. Not run: the Spring test suite (the migration changes no code); a live sign-in (no DEV password stored).
- **Not done / open:** on production, run `ANALYZE` once after the first start and build the indexes in a quiet period if the tables are large; `shared_buffers` (128 MB, cache hit 88%) and `pg_stat_statements` need a Postgres restart and a configuration change, not made; 182 never-used indexes (about 42 MB) are not removed until the statistics have gathered over a normal working period; `documents` and `document_revisions` sequential scans to be re-measured after the new statistics.

## Step 3 – server settings (DEV, 2026-12-01)

- `docker-compose.yml`, service `postgres`: `shared_buffers=768MB` (was 128MB; container limit 3g),
  `shared_preload_libraries=pg_stat_statements`, `pg_stat_statements.track=top`.
- Extension created on DEV by hand (`CREATE EXTENSION pg_stat_statements`); not in a migration. TEST/PROD: run it once after the setting is applied.
- After restart: Postgres healthy, backend healthy, 0 ERROR, WAL archive `archive_mode=on`, 783 archived, 0 failed.
- Not measured: effect of the larger cache (needs warm-up and a normal working period).

## Baseline for the next review (taken right after step 3)

- Sequential scans since start: `app_users` 82,542 (6,151 rows), `notification_email_outbox` 6,821, `audit_logs` 686,
  `documents` 9,367, `document_revisions` 12,113. Tiny tables (`user_access_profiles` 89 rows, `permissions` 260) are fine as they are.
- Unused-index candidates (0 scans so far, biggest): `audit_log_changes_pkey` 8.4 MB, `idx_documents_name_trgm` 6 MB,
  `idx_audit_logs_electronic_signature` 5.5 MB, `idx_documents_document_number_trgm` 5.5 MB. Do not drop yet: trigram indexes serve search that may not have been used since the stats began.
- Next review: after several days of normal use, read `pg_stat_statements` (top by total time) and compare the `app_users` seq-scan growth.
