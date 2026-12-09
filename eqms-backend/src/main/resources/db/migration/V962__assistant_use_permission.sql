-- The assistant (plan step 8, D12): one permission opens it. It is given through the basic profile (PS_BASE) so everyone who signs in can ask; an
-- administrator can take it off that set. The assistant explains and points; it never acts, and it only says what the asker holds.

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order, requires_audit)
SELECT gen_random_uuid(), 'security.assistant.use', 'Use the Assistant', 'System Security', 'security', 'system_access',
       'Open the assistant and ask what is needed to do something. It explains from the live rules and never acts.', 900, false
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'security.assistant.use');

INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id FROM permission_sets s, permissions p
WHERE p.code = 'security.assistant.use' AND s.code = 'PS_BASE'
  AND NOT EXISTS (SELECT 1 FROM permission_set_items i WHERE i.permission_set_id = s.id AND i.permission_id = p.id);
