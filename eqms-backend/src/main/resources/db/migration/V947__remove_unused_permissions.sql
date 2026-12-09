-- Owner decision D6 (2026-12-09): remove permissions that no server or screen check reads. Evidence:
-- docs/validation/evidence/authz_step1_2026_12_09/permission_usage.md (no @PreAuthorize, hasPermission, route guard, policy or SoD row names them).
-- The real checks are documents.admin.publishing_templates.*, documents.admin.controlled_copies_policy.*, documents.admin.manage_workflow_roles.
-- Holders lose a row in their Permission Set that granted nothing.

DELETE FROM permission_set_items
WHERE permission_id IN (
    SELECT id FROM permissions
    WHERE code IN (
        'settings.publishing_template.view',
        'settings.publishing_template.manage',
        'settings.controlled_copy_policy.view',
        'settings.controlled_copy_policy.manage',
        'documents.admin.manage',
        'training.session.manage'
    )
);

DELETE FROM permissions
WHERE code IN (
    'settings.publishing_template.view',
    'settings.publishing_template.manage',
    'settings.controlled_copy_policy.view',
    'settings.controlled_copy_policy.manage',
    'documents.admin.manage',
    'training.session.manage'
);
