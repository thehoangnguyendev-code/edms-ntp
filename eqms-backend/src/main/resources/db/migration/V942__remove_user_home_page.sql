-- Owner decision 2026-12-07: the per-user Home Page setting is removed. Everyone lands on the Dashboard after signing in.
-- The column was added by V460; the audit trail of past changes to it is not touched.
ALTER TABLE app_users DROP COLUMN IF EXISTS home_page;
