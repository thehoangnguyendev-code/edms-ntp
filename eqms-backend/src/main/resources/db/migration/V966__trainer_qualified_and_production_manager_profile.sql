-- Plan steps 1 and 6 (owner: finish the open items).
-- 1. training.trainer.qualified was in no Access Profile: it goes to the trainer profile, whose job is to teach.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id
FROM permission_sets s JOIN permissions p ON p.code = 'training.trainer.qualified'
WHERE s.code = 'PS_TR_TRAINER'
  AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);

-- 1b. audittrail.module.export is held by people on DEV only through older profiles; none of the standard profiles had it. The Auditor (reads the audit trail)
--     and the QA Manager (supervises it) get it, so a database built from the standard profiles alone has no permission that nobody can be given.
INSERT INTO permission_set_items (permission_set_id, permission_id)
SELECT s.id, p.id
FROM permission_sets s JOIN permissions p ON p.code = 'audittrail.module.export'
WHERE s.code IN ('PS_AUDITOR', 'PS_QA_MANAGER')
  AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = s.id AND x.permission_id = p.id);

-- 2. The 20th standard profile, Production Manager (SOP.0001 section 3 point 2: checks and approves documents of levels 1, 2 and 3). Proposal of the plan:
--    everything of Reviewer and Approver, sees all Document Control records (level 1), and Training at level 2 (own department), because a Production Manager
--    does not run the training of other departments. The owner may change the profile on the Access Profiles screen. Nobody is assigned here.
DO $$
DECLARE
    pid UUID;
    sid UUID;
    pname TEXT := 'Quản lý sản xuất';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_PRODUCTION_MANAGER') THEN
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system)
        VALUES ('Quản lý sản xuất (permissions)', 'PS_PRODUCTION_MANAGER', 'Kiểm tra và phê duyệt tài liệu cấp 1, 2, 3; xem toàn bộ Kiểm soát Tài liệu', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT DISTINCT sid, i.permission_id
        FROM permission_set_items i JOIN permission_sets s ON s.id = i.permission_set_id
        WHERE s.code IN ('PS_DC_REVIEWER', 'PS_DC_APPROVER');
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, p.id FROM permissions p
        WHERE p.code = 'documents.document.view_all'
          AND NOT EXISTS (SELECT 1 FROM permission_set_items x WHERE x.permission_set_id = sid AND x.permission_id = p.id);
        INSERT INTO roles (id, code, name, description, is_system, is_active, type)
        VALUES (gen_random_uuid(), 'AP_PRODUCTION_MANAGER', pname, 'Quản lý sản xuất: rà soát và phê duyệt tài liệu, xem toàn bộ Kiểm soát Tài liệu', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
END $$;
