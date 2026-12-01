-- SOP.0003 5.3.11 (transfer between sites): the sites of the company are master data, and a review of a transfer between sites says from which site to which.
-- Settings > Dictionaries > Sites: name, code, address, phone, description. A site that a review points to cannot be deleted (it can be made inactive).
CREATE TABLE IF NOT EXISTS sites (
    id          uuid PRIMARY KEY,
    code        varchar(30)  NOT NULL,
    name        varchar(200) NOT NULL,
    address     varchar(500),
    phone       varchar(50),
    description varchar(512),
    is_active   boolean      NOT NULL DEFAULT true,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_sites_name ON sites (lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS ux_sites_code ON sites (lower(code));

ALTER TABLE training_personnel_reviews ADD COLUMN IF NOT EXISTS site_from_id uuid REFERENCES sites(id);
ALTER TABLE training_personnel_reviews ADD COLUMN IF NOT EXISTS site_to_id uuid REFERENCES sites(id);

INSERT INTO permissions (id, code, name, category, module_key, group_key, description, display_order)
VALUES
    (gen_random_uuid(), 'settings.site.view', 'View Sites', 'Application Settings', 'app-settings', 'sites', 'View Site master data.', 1917),
    (gen_random_uuid(), 'settings.site.manage', 'Manage Sites', 'Application Settings', 'app-settings', 'sites', 'Create, update, and delete Site master data.', 1918)
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name, category = EXCLUDED.category, module_key = EXCLUDED.module_key,
    group_key = EXCLUDED.group_key, description = EXCLUDED.description, display_order = EXCLUDED.display_order;

-- Whoever could see or manage the Storage Locations (the last dictionary of the same kind) gets the same on Sites, so no role loses or gains a gap on deployment.
INSERT INTO permission_set_items (id, permission_set_id, permission_id)
SELECT gen_random_uuid(), old.permission_set_id, target.id
FROM permission_set_items old
JOIN permissions src ON src.id = old.permission_id
JOIN permissions target ON target.code = replace(src.code, 'settings.storage_location.', 'settings.site.')
WHERE src.code IN ('settings.storage_location.view', 'settings.storage_location.manage')
ON CONFLICT (permission_set_id, permission_id) DO NOTHING;
