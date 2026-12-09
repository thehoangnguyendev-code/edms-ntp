-- Two levels of visibility for Document Control (THIET_KE_HAI_MUC_NHIN_THAY_2026_12_09): named in the flow, or view everything.
-- The department level is removed: the permission documents.document.view_department, its permission set, and its row in the Author profile of the
-- approved matrix (V959; that proposal had listed it for Author, which would have shown the Author every document of the department).
-- The migration stops when any profile other than those two still holds the permission, so no one loses a level without a decision.

DO $$
DECLARE
    pid UUID;
BEGIN
    SELECT id INTO pid FROM permissions WHERE code = 'documents.document.view_department';
    IF pid IS NULL THEN
        RETURN;
    END IF;

    DELETE FROM permission_set_items i USING permission_sets s
    WHERE i.permission_id = pid AND i.permission_set_id = s.id AND s.code = 'PS_DC_AUTHOR';

    IF EXISTS (SELECT 1 FROM permission_set_items i JOIN permission_sets s ON s.id = i.permission_set_id
               WHERE i.permission_id = pid AND s.code <> 'PS_DOCUMENT_VIEW_DEPARTMENT') THEN
        RAISE EXCEPTION 'A permission set other than PS_DOCUMENT_VIEW_DEPARTMENT still holds documents.document.view_department: decide it first';
    END IF;
    IF EXISTS (SELECT 1 FROM permission_sets s JOIN access_profile_permission_sets a ON a.permission_set_id = s.id
               WHERE s.code = 'PS_DOCUMENT_VIEW_DEPARTMENT') THEN
        RAISE EXCEPTION 'PS_DOCUMENT_VIEW_DEPARTMENT is held by an Access Profile: decide it first';
    END IF;

    DELETE FROM permission_sets WHERE code = 'PS_DOCUMENT_VIEW_DEPARTMENT';
    DELETE FROM permissions WHERE id = pid;
END $$;
