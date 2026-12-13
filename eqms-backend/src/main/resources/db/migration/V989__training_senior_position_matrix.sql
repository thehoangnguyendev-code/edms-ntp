-- Owner decision 2026-12-11: each senior management position (Quality Manager, Production Manager) has a training matrix of its own, prepared by the people who hold the
-- permission for it; the matrix of the department no longer has that column.
--
-- Rollback (if needed): remove the matrices of scope POSITION, drop position_id, restore the unique constraint (department_id, scope) and the view of V904 or later.

ALTER TABLE training_matrices ADD COLUMN position_id UUID REFERENCES training_job_roles (id) ON DELETE RESTRICT;
ALTER TABLE training_matrices DROP CONSTRAINT ck_training_matrices_scope;
ALTER TABLE training_matrices ADD CONSTRAINT ck_training_matrices_scope CHECK (scope IN ('DEPARTMENT', 'FACTORY', 'POSITION') AND (scope = 'POSITION') = (position_id IS NOT NULL));
ALTER TABLE training_matrices DROP CONSTRAINT training_matrices_department_scope_key;
CREATE UNIQUE INDEX ux_training_matrices_department ON training_matrices (department_id, scope) WHERE scope <> 'POSITION';
CREATE UNIQUE INDEX ux_training_matrices_position ON training_matrices (position_id) WHERE scope = 'POSITION';

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'training.matrix.manage_senior', 'Manage Senior Management Matrices', p.category, p.module_key, p.group_key,
       'Prepare the matrix of a senior management position (with Manage Training Matrices).', p.display_order, p.requires_audit
  FROM permissions p WHERE p.code = 'training.matrix.manage';

INSERT INTO permission_sets (id, code, name) VALUES (gen_random_uuid(), 'TRAINING_MATRIX_SENIOR_PREPARE', 'Training - Senior Management Matrix Prepare');
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s CROSS JOIN permissions p
 WHERE s.code = 'TRAINING_MATRIX_SENIOR_PREPARE' AND p.code IN ('training.matrix.manage', 'training.matrix.view', 'training.matrix.manage_senior');

-- The effective matrix of a position applies with the one of its department (the rest of the view is unchanged).
CREATE OR REPLACE VIEW training_effective_requirements AS
WITH factory AS (
         SELECT r.id,
            r.version_id,
            r.row_no,
            r.row_group,
            r.document_id,
            r.annual_required,
            r.note,
            r.all_employees,
            r.topic_text,
            r.locked,
            r.is_gmp,
            r.training_unit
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
  WHERE NOT (EXISTS ( SELECT 1
           FROM carried c
          WHERE c.department_id = d.id))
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
     JOIN training_matrices m ON m.id = v.matrix_id AND (m.scope::text = ANY (ARRAY['DEPARTMENT'::text, 'POSITION'::text]))
  WHERE v.carries_factory_rows OR NOT (EXISTS ( SELECT 1
           FROM factory f
          WHERE f.document_id IS NOT NULL AND f.document_id = r.document_id OR f.topic_text IS NOT NULL AND training_topic_key(f.topic_text::text) = training_topic_key(r.topic_text::text)));

-- An Access Profile that carries it, held by no one until an Administrator assigns it.
INSERT INTO roles (id, code, name, description, is_system, is_active, type, created_at, updated_at)
VALUES (gen_random_uuid(), 'TRN_SENIOR_MATRIX', 'Training - Senior Management Matrix Preparer', 'Sample: prepares the matrices of the Quality Manager and the Production Manager.', FALSE, TRUE, 'CUSTOM', NOW(), NOW());
INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id)
SELECT r.id, s.id FROM roles r CROSS JOIN permission_sets s
 WHERE r.code = 'TRN_SENIOR_MATRIX' AND s.code IN ('TRAINING_MY_TRAINING', 'TRAINING_VIEW', 'TRAINING_MATRIX_SENIOR_PREPARE');

-- A draft of a department that was open at the upgrade loses the senior management ticks it can no longer show (effective and obsoleted versions keep theirs),
-- so nothing the preparer cannot see is sent for approval. A topic that was only theirs leaves the draft; rows that were already empty stay.
CREATE TEMP TABLE senior_draft_cell ON COMMIT DROP AS
SELECT c.row_id, c.position_id
  FROM training_matrix_cells c
  JOIN training_matrix_rows r ON r.id = c.row_id AND NOT r.all_employees
  JOIN training_matrix_versions v ON v.id = r.version_id AND v.status = 'DRAFT'
  JOIN training_matrices m ON m.id = v.matrix_id AND m.scope = 'DEPARTMENT'
  JOIN training_job_roles p ON p.id = c.position_id AND p.senior_management;
DELETE FROM training_matrix_cells c USING senior_draft_cell s WHERE c.row_id = s.row_id AND c.position_id = s.position_id;
DELETE FROM training_matrix_rows r
 WHERE r.id IN (SELECT row_id FROM senior_draft_cell) AND NOT EXISTS (SELECT 1 FROM training_matrix_cells c WHERE c.row_id = r.id);
