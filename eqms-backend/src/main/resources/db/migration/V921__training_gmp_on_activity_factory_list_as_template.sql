-- DEC-TRAINING-2026-12-05-01 (owner 2026-12-05, after re-reading SOP.0003.02):
-- (2A) SOP.0003 5.1 "trained in GMP" is decided by QA on the training activity (an activity such as "GMP overview" or "GMP knowledge 2027"), not on the rows of a matrix.
--      A person is trained in GMP when he or she has a valid record of an activity QA marked as GMP training. Every record belongs to an activity, paper and legacy ones too.
ALTER TABLE training_activities ADD COLUMN IF NOT EXISTS is_gmp boolean NOT NULL DEFAULT false;

-- (6A) SOP.0003 5.3.1: the head of the department builds the whole matrix of the department, the plant-wide general group included; section 3: the QA Manager approves it.
--      The factory-wide list prepared by QA becomes a template: its topics are copied as ordinary rows into a department matrix when a version is created or upgraded,
--      the head may change or take them out, and the approver sees what is missing against the list. A version that carries the copied rows says so here.
--      Until the next effective version of a department carries them, the list keeps applying on top of the department (as before), so nobody loses a requirement.
ALTER TABLE training_matrix_versions ADD COLUMN IF NOT EXISTS carries_factory_rows boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW training_effective_requirements AS
 WITH factory AS (
         SELECT r.id, r.version_id, r.row_no, r.row_group, r.document_id, r.annual_required, r.note, r.all_employees, r.topic_text, r.locked, r.is_gmp, r.training_unit
           FROM training_matrix_rows r
             JOIN training_matrix_versions v ON v.id = r.version_id AND v.status::text = 'EFFECTIVE'::text
             JOIN training_matrices m ON m.id = v.matrix_id AND m.scope::text = 'FACTORY'::text
        ), carried AS (
         SELECT m.department_id
           FROM training_matrix_versions v
             JOIN training_matrices m ON m.id = v.matrix_id AND m.scope::text = 'DEPARTMENT'::text
          WHERE v.status::text = 'EFFECTIVE'::text AND v.carries_factory_rows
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
  WHERE NOT (EXISTS ( SELECT 1 FROM carried c WHERE c.department_id = d.id))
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
  WHERE v.carries_factory_rows
     OR NOT (EXISTS ( SELECT 1
           FROM factory f
          WHERE f.document_id IS NOT NULL AND f.document_id = r.document_id OR f.topic_text IS NOT NULL AND training_topic_key(f.topic_text::text) = training_topic_key(r.topic_text::text)));
