-- SOP.0003 5.1: the initial training has three parts, each taught by another unit: HR (company rules, safety), QA (general principles of GMP), the related department (the job).
-- The unit is a property of the row of the matrix (HR, QA or RELATED; empty = not set) and of the session of an initial class that was made from it; the departments that stand for HR and QA
-- are chosen in Training Properties. Nothing is blocked by it: the organizer may change the trainer.
ALTER TABLE training_matrix_rows ADD COLUMN IF NOT EXISTS training_unit varchar(10);
ALTER TABLE training_matrix_rows DROP CONSTRAINT IF EXISTS ck_training_matrix_rows_unit;
ALTER TABLE training_matrix_rows ADD CONSTRAINT ck_training_matrix_rows_unit CHECK (training_unit IS NULL OR training_unit IN ('HR', 'QA', 'RELATED'));
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS training_unit varchar(10);
ALTER TABLE training_sessions DROP CONSTRAINT IF EXISTS ck_training_sessions_unit;
ALTER TABLE training_sessions ADD CONSTRAINT ck_training_sessions_unit CHECK (training_unit IS NULL OR training_unit IN ('HR', 'QA', 'RELATED'));
ALTER TABLE training_settings ADD COLUMN IF NOT EXISTS hr_department_id uuid REFERENCES departments(id);
ALTER TABLE training_settings ADD COLUMN IF NOT EXISTS qa_department_id uuid REFERENCES departments(id);

-- A first choice for the departments (the owner changes it in Training Properties): the department whose name starts with "Human Resources" and "Quality Assurance".
UPDATE training_settings SET
    hr_department_id = coalesce(hr_department_id, (SELECT id FROM departments WHERE is_active AND name ILIKE 'Human Resources%' ORDER BY name LIMIT 1)),
    qa_department_id = coalesce(qa_department_id, (SELECT id FROM departments WHERE is_active AND name = 'Quality Assurance' LIMIT 1))
WHERE id = 1;

CREATE OR REPLACE VIEW training_effective_requirements AS
 WITH factory AS (
         SELECT r.id, r.version_id, r.row_no, r.row_group, r.document_id, r.annual_required, r.note, r.all_employees, r.topic_text, r.locked, r.is_gmp, r.training_unit
           FROM training_matrix_rows r
             JOIN training_matrix_versions v ON v.id = r.version_id AND v.status::text = 'EFFECTIVE'::text
             JOIN training_matrices m ON m.id = v.matrix_id AND m.scope::text = 'FACTORY'::text
        )
 SELECT d.id AS department_id,
    f.id,
    f.version_id,
    f.row_no,
    'FACTORY_GENERAL'::character varying(24) AS row_group,
    f.topic_text,
    f.document_id,
    f.annual_required,
    true AS all_employees,
    f.is_gmp,
    true AS factory,
    f.training_unit
   FROM departments d
     CROSS JOIN factory f
UNION ALL
 SELECT m.department_id,
    r.id,
    r.version_id,
    r.row_no,
    r.row_group,
    r.topic_text,
    r.document_id,
    r.annual_required,
    r.all_employees,
    r.is_gmp,
    false AS factory,
    r.training_unit
   FROM training_matrix_rows r
     JOIN training_matrix_versions v ON v.id = r.version_id AND v.status::text = 'EFFECTIVE'::text
     JOIN training_matrices m ON m.id = v.matrix_id AND m.scope::text = 'DEPARTMENT'::text
  WHERE NOT (EXISTS ( SELECT 1
           FROM factory f
          WHERE f.document_id IS NOT NULL AND f.document_id = r.document_id OR f.topic_text IS NOT NULL AND training_topic_key(f.topic_text::text) = training_topic_key(r.topic_text::text)));
