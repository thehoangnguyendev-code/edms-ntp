-- Owner decision 2026-12-12: the permissions that nothing checks are deleted.
-- Six of the eight marked "(not used)" in V992 are deleted. Two were marked wrongly and stay, with their real meaning:
--   documents.admin.manage_workflow_roles  guards saving the document rules on Segregation of Duties (PUT /settings/document-administration);
--   documents.document.update_metadata     decides whether the Save / Next Step buttons show on the document screen.
-- The one SoD pair (WARN) that used training.assignment.manage goes with it.
DELETE FROM sod_constraints
 WHERE permission_code_a IN ('training.assignment.manage') OR permission_code_b IN ('training.assignment.manage');

DELETE FROM permission_set_items
 WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (
     'preferences.module.edit', 'training.admin.view', 'training.admin.requirement_templates.view',
     'training.admin.quiz.view', 'training.admin.curriculums.view', 'training.assignment.manage'));

DELETE FROM permissions WHERE code IN (
     'preferences.module.edit', 'training.admin.view', 'training.admin.requirement_templates.view',
     'training.admin.quiz.view', 'training.admin.curriculums.view', 'training.assignment.manage');

UPDATE permissions SET name = 'Save Document Segregation Rules',
    description = 'Saves the document rules on Segregation of Duties (for example, the author cannot also review). Needs an electronic signature. Viewing them needs View Document Administration.'
    WHERE code = 'documents.admin.manage_workflow_roles';
UPDATE permissions SET name = 'Save Document Details Screen',
    description = 'Shows the Save and Next Step buttons on the document details screen. The server checks its own permission again when the details are saved.'
    WHERE code = 'documents.document.update_metadata';
