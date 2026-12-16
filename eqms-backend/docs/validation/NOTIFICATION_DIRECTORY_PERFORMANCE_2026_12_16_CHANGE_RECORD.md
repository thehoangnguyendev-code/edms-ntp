# Notification directory, access profile pagination and list indexes

## Scope and invariants

2026-12-16. The requester approved the five backend performance changes and required unchanged business rules, authorization and response shapes.
NotificationAdministrationController still computes independent event and message visibility before querying. An unauthorized source must not contribute rows, counts or translations. Status, time zone, supported channels, delivery rules and existing template fingerprints remain unchanged. AccessProfileService retains its checks and capability calculation. This work does not change authentication, object membership, lifecycle, parent/child state, stored artifacts, checksums, electronic signatures, audit writes, messages or jobs.

## Implementation and risks

- NotificationPolicyService.list loads policies in one batch. NotificationAdministrationService.list uses NotificationDirectory with PostgreSQL. Filtering, ordering, page boundaries and counts are calculated in SQL. Email translations use the existing service for page IDs. Repository-only callers without a JDBC data source retain the existing in-memory implementation.
- SecurityAccessProfileController.list maps the existing paged response to AccessProfilePage including nested sort and pageable fields. DirectoryContractTest compares the old and new JSON and checks the single policy lookup batch.
- V1019 adds indexes to user_notifications, notification_email_outbox, documents, audit_logs and training_records. Verify available space and plan a quiet migration window because regular index builds can block writes. The existing descending training index remains for reverse order queries.
- NotificationDirectoryDatabaseTest runs the migration against temporary PostgreSQL tables and covers visibility, empty pages, literal search, module aliases, channel status, translation and counts. Test database connection variables are EQMS_DIRECTORY_TEST_DB, EQMS_DIRECTORY_TEST_USER and EQMS_DIRECTORY_TEST_PASSWORD.

## Evidence

Local PostgreSQL 17. Service timing excludes HTTP, authentication and rendering. The harness uses real Hibernate repositories and JDBC, clears the persistence context between requests, warms up four times and records the median of 15 calls. Both runs use copies of the two delivery tables in temporary session storage with the same cutoff. Response comparisons cover four visibility combinations and 23 variations of filters, sort and page parameters.

EXPLAIN ANALYZE trials compared five executions per variant on session-local copies. Median milliseconds for document review queue 0.473 to 0.074, audit history by object 0.816 to 0.120, and My Records by person with completed date and ID ordering 0.263 to 0.117. Document and audit copies contain the relevant columns. Training uses complete record rows. These are query timings, not endpoint latencies.

## Execution results

The paired run used the pre-change services including the existing email translation work, then the new services with indexes on the temporary delivery tables. The fixed cutoff was 2026-12-16 01:31:06 UTC (44,472 notices and 12,320 outbox entries). All 92 serialized response hashes matched. An initial comparison across different snapshots showed 16 mismatches after new deliveries. The fixed cutoff eliminated those differences.

| Page 1, 10 rows, name ascending | Total rows | Before (ms) | After (ms) |
|---|---:|---:|---:|
| All | 353 | 189.029 | 5.148 |
| In-app | 162 | 120.707 | 3.780 |
| Email | 191 | 109.392 | 3.967 |
| Sent | 203 | 140.158 | 10.676 |

The first independent baseline for all channels was 138.873 ms. Timings vary with local load. The final implementation without the two delivery indexes also matched all 92 original hashes and recorded 41.886 ms for all channels and 72.950 ms for Sent.

Maven regression selection used `*Notification*Test,*AccessProfile*Test,DirectoryContractTest,ActionMenuPageCapabilitiesTest,*EmailTemplate*Test,*MyTraining*Test,*AuditTrail*Test,*DocumentList*Test`. Of 227 selected cases, 220 passed in the first run and 7 conditional NotificationEmailOutboxDatabaseTest cases passed separately on a disposable PostgreSQL 17 database. Flyway applied through V1019 on the integration test schema. No application deployment or migration on the running EQMS database was performed.

## Rollback

Revert the scoped application changes together. The indexes are additive and can remain with the earlier application. If removal is required, use a new reviewed migration for the five indexes created by V1019. Preserve Flyway history and existing indexes.
