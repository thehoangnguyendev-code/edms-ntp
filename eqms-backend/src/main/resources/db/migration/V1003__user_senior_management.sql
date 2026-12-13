-- Owner 2026-12-13: who is a senior management person is decided by a tick on the user account (the only source for the senior management training matrix).
-- The job title dictionary keeps its own tick, which only pre-fills the tick of the account on the screen.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS senior_management boolean NOT NULL DEFAULT false;

-- People who hold a senior management job title today start ticked, so the list of the senior matrix stays as it was.
UPDATE app_users u SET senior_management = true
 WHERE EXISTS (SELECT 1 FROM positions p WHERE p.senior_management AND p.is_active AND lower(trim(p.name)) = lower(trim(u.position)));
