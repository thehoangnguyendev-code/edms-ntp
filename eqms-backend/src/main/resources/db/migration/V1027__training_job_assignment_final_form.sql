-- The final PDF of the job assignment (APD.0024) with every signature, made once when the employee accepts and then kept unchanged (owner 2026-12-17).
CREATE TABLE IF NOT EXISTS training_job_assignment_files (
    id UUID PRIMARY KEY,
    assignment_id UUID NOT NULL UNIQUE REFERENCES training_job_assignments(id),
    file_name VARCHAR(255) NOT NULL,
    provider VARCHAR(40) NOT NULL,
    stored_path TEXT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    created_by UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
