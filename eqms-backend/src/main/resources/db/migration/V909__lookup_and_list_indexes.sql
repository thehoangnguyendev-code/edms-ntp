-- Indexes found missing by the measurement of 2026-12-01 on DEV (see docs/validation/DB_PERFORMANCE_2026_12_01_CHANGE_RECORD.md). Nothing here changes a value, a
-- constraint or a query result; each index is on exactly the expression the query uses, so the planner can use it.
--
-- 1. Sign-in and every look-up by user name or e-mail ask for lower(username) = lower(?) / lower(email) = lower(?). Only trigram and plain indexes existed, so the planner
--    used the trigram index (about 12 ms) or read the whole table; a btree on the expression answers in about 0.1 ms.
-- 2. The Audit Trail list sorts by created_at DESC; without an index every page read and sorted the whole table (about 60 ms at 100,000 rows, growing with it).
-- 3. The queue metric of the e-mail outbox counts status = 'UNKNOWN' every few seconds, which had no index and read the whole table each time.
--
-- Plain CREATE INDEX (not CONCURRENTLY), as in V838: Flyway runs a migration in one transaction, and these tables are small. On a very large production table, build
-- them in a quiet period.

CREATE INDEX IF NOT EXISTS idx_app_users_username_lower ON app_users (lower(username));
CREATE INDEX IF NOT EXISTS idx_app_users_email_lower ON app_users (lower(email));
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_email_outbox_unknown ON notification_email_outbox (claimed_at) WHERE status = 'UNKNOWN';

-- The planner had no statistics for these tables (the row counts it held were far below the real ones), so it must see them now.
ANALYZE app_users;
ANALYZE audit_logs;
ANALYZE notification_email_outbox;
