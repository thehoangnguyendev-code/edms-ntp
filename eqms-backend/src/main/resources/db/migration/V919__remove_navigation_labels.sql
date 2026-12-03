-- DEC-UI-2026-12-03-10 (owner, 2026-12-03): the Navigation Labels page of Configuration is removed (menu entries can no longer be renamed).
-- The audit records already written under SYSTEM_CONFIGURATION_NAVIGATION_LABELS stay as they are; they are read with the View permission of General.

-- 1. the stored labels (an empty object on every system made so far) go from the General section
UPDATE system_configurations
   SET general_config = general_config - 'navigationLabelOverrides', updated_at = now()
 WHERE general_config ? 'navigationLabelOverrides';

-- 2. the notice "System Configuration Changed" no longer names the Manage permission of the removed page
UPDATE notification_policies
   SET recipient_rules = (SELECT COALESCE(jsonb_agg(rule), '[]'::jsonb)
                            FROM jsonb_array_elements(recipient_rules) rule
                           WHERE rule->>'value' IS DISTINCT FROM 'settings.config_navigation_labels.manage'),
       updated_at = now()
 WHERE recipient_rules::text LIKE '%settings.config_navigation_labels.manage%';

-- 3. the two permissions of the page go for good, with the rows of the permission sets that held them (as V806 did for the old pair)
DELETE FROM permission_set_items
 WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('settings.config_navigation_labels.view', 'settings.config_navigation_labels.manage'));
DELETE FROM permissions WHERE code IN ('settings.config_navigation_labels.view', 'settings.config_navigation_labels.manage');
