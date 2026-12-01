-- People named on a paper training record who have no account (they left the company): kept with the revision and its department so that nobody who was trained on paper is lost.
-- They get no personal training record (there is no person to attach it to); they are listed on the Distribution List of the revision, in the list the department sent.
CREATE TABLE IF NOT EXISTS training_legacy_trainees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    revision_id UUID NOT NULL REFERENCES document_revisions(id),
    department_id UUID NOT NULL REFERENCES departments(id),
    full_name VARCHAR(255) NOT NULL,
    employee_code VARCHAR(60),
    created_by UUID REFERENCES app_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_training_legacy_trainees ON training_legacy_trainees (revision_id, department_id, lower(full_name), coalesce(lower(employee_code), ''));
