-- Owner decision 2026-12-11: only the Administrator assigns permissions and signs in during maintenance.
-- Nothing is locked: the Administrator may give these rights to another profile again on screen.

-- 1. Administrator exists everywhere (a database built from the migrations did not have it).
INSERT INTO roles (id, code, name, description, is_system, is_active, type)
SELECT gen_random_uuid(), 'ADMINISTRATOR', 'Administrator', 'Configuration, users and permissions', TRUE, TRUE, 'SYSTEM'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'ADMINISTRATOR' OR name = 'Administrator');

INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id, assigned_at)
SELECT a.id, s.id, NOW() FROM roles a CROSS JOIN permission_sets s
WHERE a.code = 'ADMINISTRATOR' AND s.code = 'SYSTEM_ADMINISTRATION'
ON CONFLICT DO NOTHING;

-- 2. It takes over the work of the two administrator profiles of the matrix, which go away below.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT target.id, source.permission_id
FROM permission_sets target
CROSS JOIN (SELECT DISTINCT i.permission_id
            FROM roles r
            JOIN access_profile_permission_sets l ON l.access_profile_id = r.id
            JOIN permission_set_items i ON i.permission_set_id = l.permission_set_id
            WHERE r.code IN ('AP_SYS_ADMIN', 'AP_USER_ADMIN')
            UNION
            SELECT id FROM permissions
            WHERE code IN ('security.permission_sets.update', 'security.access_profiles.update', 'security.access_profiles.assign',
                           'security.workflow_authorization.manage', 'security.sod.manage', 'security.object_rules.manage',
                           'security.maintenance.bypass')) source
WHERE target.code = 'SYSTEM_ADMINISTRATION'
ON CONFLICT DO NOTHING;

-- 3. The other administrator profiles go. A report scope that named one keeps its restriction, on Administrator.
INSERT INTO report_template_role_scopes (definition_code, role_id, scope_code)
SELECT s.definition_code, a.id, s.scope_code
FROM report_template_role_scopes s
JOIN roles r ON r.id = s.role_id AND r.code IN ('ADMIN_NO_BYPASS', 'AP_SYS_ADMIN', 'AP_UAT_DOCUMENT_SECURITY_ADMIN', 'AP_USER_ADMIN', 'DCV_SECURITY', 'DCV_SEC_NO_USER_VIEW', 'DCV_SEC_UPDATE_ONLY')
CROSS JOIN (SELECT id FROM roles WHERE code = 'ADMINISTRATOR') a
ON CONFLICT DO NOTHING;

DELETE FROM report_template_role_scopes WHERE role_id IN (SELECT id FROM roles WHERE code IN ('ADMIN_NO_BYPASS', 'AP_SYS_ADMIN', 'AP_UAT_DOCUMENT_SECURITY_ADMIN', 'AP_USER_ADMIN', 'DCV_SECURITY', 'DCV_SEC_NO_USER_VIEW', 'DCV_SEC_UPDATE_ONLY'));
DELETE FROM dashboard_role_layouts WHERE role_id IN (SELECT id FROM roles WHERE code IN ('ADMIN_NO_BYPASS', 'AP_SYS_ADMIN', 'AP_UAT_DOCUMENT_SECURITY_ADMIN', 'AP_USER_ADMIN', 'DCV_SECURITY', 'DCV_SEC_NO_USER_VIEW', 'DCV_SEC_UPDATE_ONLY'));
DELETE FROM roles WHERE code IN ('ADMIN_NO_BYPASS', 'AP_SYS_ADMIN', 'AP_UAT_DOCUMENT_SECURITY_ADMIN', 'AP_USER_ADMIN', 'DCV_SECURITY', 'DCV_SEC_NO_USER_VIEW', 'DCV_SEC_UPDATE_ONLY');

-- 4. The rights are taken out of every permission set the Administrator profile does not use.
DELETE FROM permission_set_items i
USING permissions p
WHERE i.permission_id = p.id
  AND p.code IN ('security.permission_sets.update', 'security.access_profiles.update', 'security.access_profiles.assign',
                 'security.workflow_authorization.manage', 'security.sod.manage', 'security.object_rules.manage', 'security.maintenance.bypass')
  AND NOT EXISTS (SELECT 1 FROM access_profile_permission_sets l
                  JOIN roles r ON r.id = l.access_profile_id
                  WHERE l.permission_set_id = i.permission_set_id AND r.code = 'ADMINISTRATOR');

-- 5. The owner's two accounts hold Administrator; nobody else does.
INSERT INTO user_access_profiles (user_id, access_profile_id, assigned_at)
SELECT u.id, a.id, NOW()
FROM app_users u CROSS JOIN (SELECT id FROM roles WHERE code = 'ADMINISTRATOR') a
WHERE u.username IN ('admin', 'admin.thehoang')
ON CONFLICT DO NOTHING;

DELETE FROM user_access_profiles x
USING roles r, app_users u
WHERE x.access_profile_id = r.id AND r.code = 'ADMINISTRATOR' AND x.user_id = u.id
  AND u.username NOT IN ('admin', 'admin.thehoang')
  AND EXISTS (SELECT 1 FROM app_users o WHERE o.username IN ('admin', 'admin.thehoang'));
