-- Training open points 2026-12-16 (4): the person asked to accept a job assignment may return it with a reason; it goes back to Draft.
ALTER TABLE training_job_assignments ADD COLUMN IF NOT EXISTS return_reason text;
ALTER TABLE training_job_assignments ADD COLUMN IF NOT EXISTS returned_at timestamptz;
