-- Step 6. The standard Access Profiles of the approved matrix (ACCESS_PROFILE_MATRIX_PROPOSAL_2026_12_09.xlsx, owner approval 2026-12-09):
-- 19 profiles, each with one permission set of the same name. Nobody is assigned to them here; an administrator assigns them to people.
-- Permission codes the proposal listed that no longer exist (retired in V947) are not created; the ones that were renamed are mapped:
--   settings.publishing_template.* -> documents.admin.publishing_templates.*, settings.controlled_copy_policy.* -> documents.admin.controlled_copies_policy.*.
-- A profile name that another profile already has (a fresh database has system profiles named Reviewer, Author...) gets the suffix "(standard profile)".
-- Idempotent: a profile or set that already exists by code is left as it is.

DO $$
DECLARE
    pid UUID;
    sid UUID;
    pname TEXT;
BEGIN
    -- BASE: 7 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_BASE') THEN
        pname := 'Người dùng cơ bản';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Người dùng cơ bản (permissions)', 'PS_BASE', 'Việc cá nhân: bảng điều khiển, thông báo, tuỳ chọn, kiến thức, đào tạo của tôi', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('dashboard.module.view', 'notifications.module.view', 'preferences.module.edit', 'preferences.module.view', 'self_service.knowledge.view', 'training.module.view', 'training.self.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_BASE', pname, 'Mọi tài khoản: Việc cá nhân: bảng điều khiển, thông báo, tuỳ chọn, kiến thức, đào tạo của tôi', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- DC_VIEWER: 19 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_VIEWER') THEN
        pname := 'View Only';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('View Only (permissions)', 'PS_DC_VIEWER', 'Đọc tài liệu hiệu lực, nhận và in bản sao', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('documents.controlled_copy.cancel_request', 'documents.controlled_copy.download_file', 'documents.controlled_copy.print', 'documents.controlled_copy.report_lost_damaged', 'documents.controlled_copy.request', 'documents.controlled_copy.upload_evidence', 'documents.controlled_copy.view', 'documents.controlled_copy.view_file', 'documents.document.preview_published', 'documents.document.view', 'documents.form.record_physical_copy', 'documents.module.view', 'documents.online_record.view', 'documents.uncontrolled_copy.cancel_request', 'documents.uncontrolled_copy.download_file', 'documents.uncontrolled_copy.preview_file', 'documents.uncontrolled_copy.request', 'documents.uncontrolled_copy.view', 'documents.uncontrolled_copy.view_file');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_VIEWER', pname, 'Người chỉ đọc, người nhận bản sao: Đọc tài liệu hiệu lực, nhận và in bản sao', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- DC_AUTHOR: 20 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_AUTHOR') THEN
        pname := 'Author';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Author (permissions)', 'PS_DC_AUTHOR', 'Tạo tài liệu, soạn và trình phiên bản', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('documents.controlled_copy.request', 'documents.document.configure_initial_workflow', 'documents.document.create', 'documents.document.edit_metadata', 'documents.document.preview_published', 'documents.document.update_metadata', 'documents.document.view', 'documents.document.view_department', 'documents.module.view', 'documents.online_record.update', 'documents.online_record.view', 'documents.revision.cancel', 'documents.revision.edit_onlyoffice', 'documents.revision.preview', 'documents.revision.submit_review', 'documents.revision.sync_onlyoffice', 'documents.revision.update_draft_metadata', 'documents.revision.upgrade', 'documents.revision.upload_source', 'documents.uncontrolled_copy.request');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_AUTHOR', pname, 'Người soạn thảo: Tạo tài liệu, soạn và trình phiên bản', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
        INSERT INTO access_profile_workflow_roles (access_profile_id, workflow_role) VALUES (pid, 'DOCUMENT_AUTHOR');
    END IF;
    -- DC_COAUTHOR: 9 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_COAUTHOR') THEN
        pname := 'Co-Author';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Co-Author (permissions)', 'PS_DC_COAUTHOR', 'Sửa nội dung bản nháp được giao; không trình, không huỷ', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('documents.controlled_copy.request', 'documents.document.preview_published', 'documents.document.view', 'documents.module.view', 'documents.revision.edit_onlyoffice', 'documents.revision.preview', 'documents.revision.sync_onlyoffice', 'documents.revision.upload_source', 'documents.uncontrolled_copy.request');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_COAUTHOR', pname, 'Người cùng soạn: Sửa nội dung bản nháp được giao; không trình, không huỷ', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- DC_REVIEWER: 8 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_REVIEWER') THEN
        pname := 'Reviewer';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Reviewer (permissions)', 'PS_DC_REVIEWER', 'Rà soát hoặc trả lại', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('documents.controlled_copy.request', 'documents.document.preview_published', 'documents.document.view', 'documents.module.view', 'documents.revision.preview', 'documents.revision.reject_review', 'documents.revision.review', 'documents.uncontrolled_copy.request');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_REVIEWER', pname, 'Người rà soát: Rà soát hoặc trả lại', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
        INSERT INTO access_profile_workflow_roles (access_profile_id, workflow_role) VALUES (pid, 'DOCUMENT_REVIEWER');
    END IF;
    -- DC_APPROVER: 10 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_APPROVER') THEN
        pname := 'Approver';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Approver (permissions)', 'PS_DC_APPROVER', 'Phê duyệt hoặc trả lại; duyệt hồ sơ trực tuyến', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('documents.controlled_copy.request', 'documents.document.preview_published', 'documents.document.view', 'documents.module.view', 'documents.online_record.approve', 'documents.revision.approve', 'documents.revision.preview', 'documents.revision.reject_approval', 'documents.uncontrolled_copy.distribute', 'documents.uncontrolled_copy.request');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_APPROVER', pname, 'Người phê duyệt: Phê duyệt hoặc trả lại; duyệt hồ sơ trực tuyến', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
        INSERT INTO access_profile_workflow_roles (access_profile_id, workflow_role) VALUES (pid, 'DOCUMENT_APPROVER');
    END IF;
    -- DC_DCO: 80 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_DC_DCO') THEN
        pname := 'DCO';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('DCO (permissions)', 'PS_DC_DCO', 'Vận hành Kiểm soát Tài liệu: ban hành, phân phối, thu hồi, cấu hình tài liệu', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('audit.view', 'audittrail.module.view', 'documents.admin.controlled_copies_policy.manage', 'documents.admin.controlled_copies_policy.view', 'documents.admin.document_types.manage', 'documents.admin.document_types.view', 'documents.admin.knowledge_categories.manage', 'documents.admin.knowledge_categories.view', 'documents.admin.manage_workflow_roles', 'documents.admin.name_formats.manage', 'documents.admin.name_formats.view', 'documents.admin.properties.manage', 'documents.admin.properties.view', 'documents.admin.publishing_templates.manage', 'documents.admin.publishing_templates.view', 'documents.admin.uncontrolled_copies_policy.manage', 'documents.admin.uncontrolled_copies_policy.view', 'documents.admin.view', 'documents.controlled_copy.cancel_request', 'documents.controlled_copy.distribute', 'documents.controlled_copy.download_evidence', 'documents.controlled_copy.download_file', 'documents.controlled_copy.expire', 'documents.controlled_copy.print', 'documents.controlled_copy.recall', 'documents.controlled_copy.receive_as_dco', 'documents.controlled_copy.replace_lost_damaged', 'documents.controlled_copy.report_lost_damaged', 'documents.controlled_copy.request', 'documents.controlled_copy.upload_evidence', 'documents.controlled_copy.view', 'documents.controlled_copy.view_all', 'documents.controlled_copy.view_evidence', 'documents.controlled_copy.view_file', 'documents.distribution.manage', 'documents.document.cancel', 'documents.document.configure_initial_workflow', 'documents.document.configure_next_metadata', 'documents.document.create', 'documents.document.edit_metadata', 'documents.document.obsolete', 'documents.document.preview_published', 'documents.document.reopen', 'documents.document.view', 'documents.document.view_all', 'documents.form.download_executed_record', 'documents.form.record_physical_copy', 'documents.form.view_executed_records', 'documents.module.view', 'documents.online_record.manage', 'documents.online_record.view', 'documents.revision.cancel', 'documents.revision.configure_next_approvers', 'documents.revision.configure_next_correlated_documents', 'documents.revision.configure_next_related_documents', 'documents.revision.configure_next_reviewers', 'documents.revision.obsolete', 'documents.revision.open_publishing_workspace', 'documents.revision.preview', 'documents.revision.publish', 'documents.revision.upgrade', 'documents.training.complete', 'documents.training.manage', 'documents.uncontrolled_copy.cancel_request', 'documents.uncontrolled_copy.distribute', 'documents.uncontrolled_copy.download_file', 'documents.uncontrolled_copy.preview_file', 'documents.uncontrolled_copy.request', 'documents.uncontrolled_copy.view', 'documents.uncontrolled_copy.view_all', 'documents.uncontrolled_copy.view_file', 'report.module.export', 'report.module.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.run.create', 'reports.run.view_own', 'reports.schedule.view', 'security.object_rules.share_knowledge_any_department', 'self_service.knowledge.view_all');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_DC_DCO', pname, 'Nhân viên kiểm soát tài liệu (QA): Vận hành Kiểm soát Tài liệu: ban hành, phân phối, thu hồi, cấu hình tài liệu', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
        INSERT INTO access_profile_workflow_roles (access_profile_id, workflow_role) VALUES (pid, 'DCO');
    END IF;
    -- TR_TRAINER: 13 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_TR_TRAINER') THEN
        pname := 'Người đào tạo';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Người đào tạo (permissions)', 'PS_TR_TRAINER', 'Đứng lớp, ghi kết quả, soạn bài kiểm tra của mình, nhập hồ sơ giấy', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('training.activity.conduct', 'training.activity.view', 'training.assessment.manage', 'training.assessment.record', 'training.assessment.view', 'training.compliance.view', 'training.job_assignment.view', 'training.material.manage', 'training.matrix.view', 'training.paper.transcribe', 'training.record.view', 'training.requirement.view', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_TR_TRAINER', pname, 'Người được phân công dạy: Đứng lớp, ghi kết quả, soạn bài kiểm tra của mình, nhập hồ sơ giấy', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- TR_COORD: 16 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_TR_COORD') THEN
        pname := 'Điều phối đào tạo bộ phận';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Điều phối đào tạo bộ phận (permissions)', 'PS_TR_COORD', 'Đánh giá ảnh hưởng, lập ma trận, tổ chức lớp, soạn bản giao việc', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('training.activity.cancel', 'training.activity.organize', 'training.activity.view', 'training.approval.designate', 'training.assignment.manage', 'training.code.allocate', 'training.compliance.view', 'training.document_impact.manage', 'training.job_assignment.manage', 'training.job_assignment.view', 'training.matrix.manage', 'training.matrix.view', 'training.record.view', 'training.requirement.view', 'training.signature.manage', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_TR_COORD', pname, 'Người được trưởng đơn vị giao (gồm HCNS): Đánh giá ảnh hưởng, lập ma trận, tổ chức lớp, soạn bản giao việc', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- TR_HEAD: 17 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_TR_HEAD') THEN
        pname := 'Trưởng đơn vị';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Trưởng đơn vị (permissions)', 'PS_TR_HEAD', 'Rà soát, duyệt nội dung đào tạo, xác nhận chữ ký mẫu của nhân viên', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('report.module.export', 'report.module.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.run.create', 'reports.run.view_own', 'reports.schedule.view', 'training.activity.view', 'training.compliance.view', 'training.content.review', 'training.job_assignment.view', 'training.matrix.view', 'training.record.view', 'training.requirement.review', 'training.requirement.view', 'training.signature.confirm', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_TR_HEAD', pname, 'Trưởng đơn vị liên quan: Rà soát, duyệt nội dung đào tạo, xác nhận chữ ký mẫu của nhân viên', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- QA_TRAINING: 27 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_QA_TRAINING') THEN
        pname := 'QA phụ trách đào tạo';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('QA phụ trách đào tạo (permissions)', 'PS_QA_TRAINING', 'Lập yêu cầu, tổ chức đào tạo ban đầu/định kỳ, cấp mã, xác nhận hoàn thành, hồ sơ', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('report.module.export', 'report.module.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.run.create', 'reports.run.view_own', 'reports.schedule.view', 'training.activity.cancel', 'training.activity.close', 'training.activity.organize', 'training.activity.view', 'training.annex.view', 'training.approval.reassign', 'training.assessment.view', 'training.attendance.receive', 'training.code.allocate', 'training.compliance.view', 'training.job_assignment.view', 'training.matrix.manage', 'training.matrix.view', 'training.paper.verify', 'training.record.export', 'training.record.view', 'training.requirement.prepare', 'training.requirement.view', 'training.scope.all', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_QA_TRAINING', pname, 'Nhân viên QA được phân công: Lập yêu cầu, tổ chức đào tạo ban đầu/định kỳ, cấp mã, xác nhận hoàn thành, hồ sơ', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- QA_MANAGER: 37 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_QA_MANAGER') THEN
        pname := 'Trưởng phòng QA';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Trưởng phòng QA (permissions)', 'PS_QA_MANAGER', 'Duyệt ma trận, nội dung, bài kiểm tra, ngoại lệ; giám sát audit trail, sao lưu, quyền', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('audit.export', 'audit.review.manage', 'audit.review.view', 'audit.view', 'audittrail.module.view', 'backup.module.view', 'backup.rehearsal.approve', 'dashboard.admin.view', 'notifications.recipient.qa_manager', 'report.module.export', 'report.module.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.run.create', 'reports.run.view_all', 'reports.run.view_own', 'reports.schedule.view', 'security.access_review.manage', 'security.access_review.view', 'training.activity.view', 'training.annex.enable', 'training.annex.view', 'training.assessment.approve', 'training.assessment.manage_all', 'training.assessment.view', 'training.compliance.view', 'training.content.approve', 'training.job_assignment.exception.approve', 'training.job_assignment.view', 'training.matrix.approve', 'training.matrix.view', 'training.record.view', 'training.record.void', 'training.requirement.view', 'training.scope.all', 'training.signature.view', 'training.trainer.exception.approve');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_QA_MANAGER', pname, 'QA Manager: Duyệt ma trận, nội dung, bài kiểm tra, ngoại lệ; giám sát audit trail, sao lưu, quyền', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- QM: 10 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_QM') THEN
        pname := 'QM (Quản lý chất lượng)';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('QM (Quản lý chất lượng) (permissions)', 'PS_QM', 'Duyệt yêu cầu đào tạo', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('training.activity.view', 'training.compliance.view', 'training.job_assignment.view', 'training.matrix.view', 'training.quality_manager', 'training.record.view', 'training.requirement.approve', 'training.requirement.view', 'training.scope.all', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_QM', pname, 'QM: Duyệt yêu cầu đào tạo', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- RPT_AUTHOR: 17 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_RPT_AUTHOR') THEN
        pname := 'Người soạn mẫu báo cáo';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Người soạn mẫu báo cáo (permissions)', 'PS_RPT_AUTHOR', 'Soạn mẫu, hẹn lịch gửi', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('report.module.export', 'report.module.view', 'reports.appearance.manage', 'reports.appearance.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.definition.discard_revision', 'reports.definition.manage', 'reports.definition.upgrade', 'reports.definition.view', 'reports.name_format.manage', 'reports.properties.view', 'reports.run.create', 'reports.run.view_own', 'reports.schedule.manage', 'reports.schedule.view', 'reports.types.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_RPT_AUTHOR', pname, 'Người được giao làm báo cáo: Soạn mẫu, hẹn lịch gửi', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- RPT_APPROVER: 16 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_RPT_APPROVER') THEN
        pname := 'Người duyệt mẫu báo cáo';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Người duyệt mẫu báo cáo (permissions)', 'PS_RPT_APPROVER', 'Duyệt mẫu, bật/tắt, quản lý lưu giữ', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('report.module.export', 'report.module.view', 'reports.artifact.download', 'reports.catalog.view', 'reports.definition.approve', 'reports.definition.set_enabled', 'reports.definition.view', 'reports.properties.manage', 'reports.properties.view', 'reports.retention.manage', 'reports.run.create', 'reports.run.view_all', 'reports.run.view_own', 'reports.schedule.view', 'reports.types.manage', 'reports.types.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_RPT_APPROVER', pname, 'QA: Duyệt mẫu, bật/tắt, quản lý lưu giữ', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- AUDITOR: 25 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_AUDITOR') THEN
        pname := 'Thanh tra / Kiểm toán (chỉ xem)';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Thanh tra / Kiểm toán (chỉ xem) (permissions)', 'PS_AUDITOR', 'Xem tài liệu, hồ sơ đào tạo và audit trail; không sửa gì', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('audit.review.view', 'audit.view', 'audittrail.module.view', 'documents.controlled_copy.view', 'documents.controlled_copy.view_all', 'documents.document.preview_published', 'documents.document.view', 'documents.document.view_all', 'documents.form.view_executed_records', 'documents.module.view', 'documents.online_record.view', 'documents.revision.preview', 'documents.uncontrolled_copy.view', 'documents.uncontrolled_copy.view_all', 'report.module.view', 'reports.catalog.view', 'reports.run.view_own', 'training.activity.view', 'training.compliance.view', 'training.job_assignment.view', 'training.matrix.view', 'training.record.view', 'training.requirement.view', 'training.scope.all', 'training.signature.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_AUDITOR', pname, 'Kiểm toán nội bộ, đoàn thanh tra: Xem tài liệu, hồ sơ đào tạo và audit trail; không sửa gì', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- SYS_ADMIN: 51 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_SYS_ADMIN') THEN
        pname := 'Admin hệ thống';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Admin hệ thống (permissions)', 'PS_SYS_ADMIN', 'Cấu hình, danh mục, thông báo; không làm nghiệp vụ, không cấp quyền', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('dashboard.admin.view', 'security.maintenance.bypass', 'settings.announcement.manage', 'settings.announcement.view', 'settings.business_unit.manage', 'settings.business_unit.view', 'settings.config_features.manage', 'settings.config_features.view', 'settings.config_general.manage', 'settings.config_general.view', 'settings.config_image_watermark.manage', 'settings.config_image_watermark.view', 'settings.config_integrations.manage', 'settings.config_integrations.view', 'settings.config_notifications.manage', 'settings.config_notifications.view', 'settings.config_preview_file.manage', 'settings.config_preview_file.view', 'settings.config_security.manage', 'settings.config_security.view', 'settings.department.manage', 'settings.department.view', 'settings.education.degree_level.manage', 'settings.education.degree_level.view', 'settings.education.school.manage', 'settings.education.school.view', 'settings.electronic_signature.manage', 'settings.electronic_signature.view', 'settings.email_template.manage', 'settings.email_template.view', 'settings.notification_policy.manage', 'settings.notification_policy.view', 'settings.object_numbering.manage', 'settings.object_numbering.view', 'settings.position.manage', 'settings.position.view', 'settings.retention_policy.manage', 'settings.retention_policy.view', 'settings.storage_location.manage', 'settings.storage_location.view', 'settings.system_info.view', 'training.admin.curriculums.view', 'training.admin.manage', 'training.admin.properties.view', 'training.admin.quiz.view', 'training.admin.requirement_templates.view', 'training.admin.view', 'training.annex.manage', 'training.annex.view', 'training.settings.manage', 'training.settings.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_SYS_ADMIN', pname, 'IT: Cấu hình, danh mục, thông báo; không làm nghiệp vụ, không cấp quyền', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- USER_ADMIN: 19 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_USER_ADMIN') THEN
        pname := 'Admin người dùng và phân quyền';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Admin người dùng và phân quyền (permissions)', 'PS_USER_ADMIN', 'Tài khoản, hồ sơ truy cập, chính sách phân quyền', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('audit.view', 'audittrail.module.view', 'security.access_profiles.assign', 'security.access_profiles.update', 'security.access_profiles.view', 'security.access_review.view', 'security.object_rules.manage', 'security.permission_sets.update', 'security.permission_sets.view', 'security.sod.manage', 'security.sod.view', 'security.workflow_authorization.manage', 'security.workflow_authorization.view', 'settings.user.create', 'settings.user.edit', 'settings.user.force_logout', 'settings.user.reset_mfa', 'settings.user.reset_password', 'settings.user.view');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_USER_ADMIN', pname, 'Người quản lý tài khoản: Tài khoản, hồ sơ truy cập, chính sách phân quyền', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
    -- BACKUP_OP: 4 permissions
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AP_BACKUP_OP') THEN
        pname := 'Phụ trách sao lưu';
        IF EXISTS (SELECT 1 FROM roles WHERE name = pname) THEN pname := pname || ' (standard profile)'; END IF;
        INSERT INTO permission_sets (name, code, description, active, system) VALUES ('Phụ trách sao lưu (permissions)', 'PS_BACKUP_OP', 'Theo dõi sao lưu, ghi nhận khôi phục', true, false) RETURNING id INTO sid;
        INSERT INTO permission_set_items (permission_set_id, permission_id)
        SELECT sid, id FROM permissions WHERE code IN ('backup.admin.manage', 'backup.alert.receive', 'backup.module.view', 'backup.rehearsal.record');
        INSERT INTO roles (id, code, name, description, is_system, is_active, type) VALUES (gen_random_uuid(), 'AP_BACKUP_OP', pname, 'IT: Theo dõi sao lưu, ghi nhận khôi phục', false, true, 'CUSTOM') RETURNING id INTO pid;
        INSERT INTO access_profile_permission_sets (access_profile_id, permission_set_id) VALUES (pid, sid);
    END IF;
END $$;
