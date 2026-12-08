-- DEC-SEC-2026-12-07-01 (owner, 2026-12-07): a user account is never deleted; it is only suspended or terminated, so the person named
-- in records, signatures and the Audit Trail stays (EU-GMP Annex 11 and Chapter 4). The function and its permission are removed.
-- Suspend and Terminate use settings.user.edit, so no one loses them. Audit records already written as USER_DELETED stay as they are.
DELETE FROM permission_set_items
 WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'settings.user.delete');
DELETE FROM permissions WHERE code = 'settings.user.delete';
