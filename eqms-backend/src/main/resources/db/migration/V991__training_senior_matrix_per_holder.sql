-- Owner decision 2026-12-11: the matrix of senior management is for a job title (Positions) and the person who holds it, not for a Work Position made by hand.
-- A new holder gets a new matrix.
--
-- Rollback (if needed): drop the columns below, remove the POSITION matrices made with them and their training_job_roles rows.

ALTER TABLE positions ADD COLUMN senior_management BOOLEAN NOT NULL DEFAULT FALSE;

-- one hidden row per (job title, holder): the column of that matrix, and what training_person_positions points at
ALTER TABLE training_job_roles ADD COLUMN hr_position_id UUID REFERENCES positions (id) ON DELETE RESTRICT;
ALTER TABLE training_job_roles ADD COLUMN holder_user_id UUID REFERENCES app_users (id) ON DELETE RESTRICT;
ALTER TABLE training_job_roles ADD CONSTRAINT ck_training_job_roles_holder CHECK ((hr_position_id IS NULL) = (holder_user_id IS NULL));
CREATE UNIQUE INDEX ux_training_job_roles_holder ON training_job_roles (hr_position_id, holder_user_id) WHERE holder_user_id IS NOT NULL;

ALTER TABLE training_person_positions DROP CONSTRAINT training_person_positions_source_check;
ALTER TABLE training_person_positions ADD CONSTRAINT training_person_positions_source_check CHECK (source IN ('MIGRATION', 'JOB_ASSIGNMENT', 'ADMIN', 'SENIOR_MATRIX'));

-- SOP.0003 5.1 training methods, said per row of the matrix of senior management
ALTER TABLE training_matrix_rows ADD COLUMN training_method VARCHAR(20);
ALTER TABLE training_matrix_rows ADD CONSTRAINT ck_training_matrix_rows_method CHECK (training_method IS NULL OR training_method IN ('SELF_READING', 'CLASSROOM', 'HYBRID', 'PRACTICAL'));

-- Work Positions flagged "senior management" by hand are no longer a thing: those without a matrix are switched off.
UPDATE training_job_roles r SET senior_management = FALSE, is_active = FALSE, version = r.version + 1, updated_at = now()
 WHERE r.senior_management AND r.holder_user_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM training_matrices m WHERE m.position_id = r.id)
   AND NOT EXISTS (SELECT 1 FROM training_person_positions p WHERE p.position_id = r.id AND p.valid_to IS NULL);
