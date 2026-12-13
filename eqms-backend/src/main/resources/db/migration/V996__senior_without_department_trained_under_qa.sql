-- DEC-TRAINING-2026-12-12-01: a person of senior management who has no department of their own is trained under the QA department of Training Properties
-- (SOP.0003 5.3.1: QA makes the matrix of senior management; 5.3.10: QA keeps the training records). The account keeps its department blank.
-- The matrices, the hidden positions and the position records made after V994 without a department are moved to that department; nothing changes when the setting is empty.
UPDATE training_job_roles r SET department_id = s.qa_department_id
  FROM training_settings s
 WHERE s.id = 1 AND s.qa_department_id IS NOT NULL AND r.department_id IS NULL AND r.holder_user_id IS NOT NULL AND r.senior_management;

UPDATE training_matrices m SET department_id = s.qa_department_id
  FROM training_settings s
 WHERE s.id = 1 AND s.qa_department_id IS NOT NULL AND m.department_id IS NULL AND m.scope = 'POSITION';

UPDATE training_person_positions p SET department_id = r.department_id
  FROM training_job_roles r
 WHERE r.id = p.position_id AND r.holder_user_id IS NOT NULL AND p.department_id IS NULL AND r.department_id IS NOT NULL;

-- the rows for all employees of a department are not ticked for the hidden position of a person whose account has no department
DELETE FROM training_matrix_cells c USING training_matrix_rows r, training_matrix_versions v, training_matrices m, training_job_roles jr, app_users h
 WHERE c.row_id = r.id AND r.version_id = v.id AND v.matrix_id = m.id AND m.scope = 'DEPARTMENT' AND r.all_employees
   AND jr.id = c.position_id AND jr.holder_user_id = h.id AND nullif(trim(h.department), '') IS NULL;
