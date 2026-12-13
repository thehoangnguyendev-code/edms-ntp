-- Owner decision 2026-12-12 (option B): a director is a senior management position and belongs to no department.
-- The position, the account, the matrix of that person and the job role behind it may then have no department; every other
-- matrix and job role still has one (the checks below), so no department screen loses a row.
ALTER TABLE training_matrices ALTER COLUMN department_id DROP NOT NULL;
ALTER TABLE training_matrices ADD CONSTRAINT ck_training_matrices_department
    CHECK (department_id IS NOT NULL OR scope = 'POSITION');
ALTER TABLE training_job_roles ALTER COLUMN department_id DROP NOT NULL;
ALTER TABLE training_job_roles ADD CONSTRAINT ck_training_job_roles_department
    CHECK (department_id IS NOT NULL OR (senior_management AND holder_user_id IS NOT NULL));
