-- Owner decision DEC-WORKFLOW-DIAGRAM-REMOVAL-2026-12-08: the workflow diagram feature of Document Control and Training Management is removed,
-- together with its data. Replaces DEC-WORKFLOW-DIAGRAM-2026-11-27. The audit trail records of earlier changes stay.
-- Workflow Authorization (roles and action policies) is a different feature and is not touched.

DELETE FROM permission_set_items
 WHERE permission_id IN (SELECT id FROM permissions WHERE code IN
       ('documents.workflow_diagram.view', 'documents.workflow_diagram.manage',
        'training.workflow_diagram.view', 'training.workflow_diagram.manage'));

DELETE FROM permissions
 WHERE code IN ('documents.workflow_diagram.view', 'documents.workflow_diagram.manage',
                'training.workflow_diagram.view', 'training.workflow_diagram.manage');

DROP TABLE workflow_diagram_versions;
DROP TABLE workflow_diagrams;
DROP FUNCTION workflow_diagram_versions_immutable();
