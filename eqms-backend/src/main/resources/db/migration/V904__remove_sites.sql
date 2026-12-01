-- Owner decision 2026-11-30: "transfer between sites" in SOP.0003 5.3.11 means a transfer between Departments, so the Sites dictionary (V900) is removed.
ALTER TABLE training_personnel_reviews DROP COLUMN IF EXISTS site_from_id;
ALTER TABLE training_personnel_reviews DROP COLUMN IF EXISTS site_to_id;
DELETE FROM permission_set_items WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('settings.site.view', 'settings.site.manage'));
DELETE FROM permissions WHERE code IN ('settings.site.view', 'settings.site.manage');
DROP TABLE IF EXISTS sites;
