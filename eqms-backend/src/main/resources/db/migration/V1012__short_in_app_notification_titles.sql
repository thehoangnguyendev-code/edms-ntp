-- NOTIFICATION-TITLES-2026-12-14 (owner request): the title of an in-app notification says in a few words what happened; the record, its code and its name stay in the text below it.
-- Only a title that still is as supplied is changed (an administrator's own wording stays). E-mail subjects are not changed. The Vietnamese wording stays with its version.
CREATE TEMPORARY TABLE short_titles (event_code text, old_title text, new_title text, old_vi text, new_vi text) ON COMMIT DROP;
INSERT INTO short_titles VALUES
    ('access_review.campaign_changed', 'Access Review Campaign Created or Cancelled', 'Access review changed', 'Đợt rà soát quyền truy cập được tạo hoặc huỷ', 'Đợt rà soát quyền thay đổi'),
    ('audit.review_campaign_changed', 'Audit Trail Review Campaign Cancelled', 'Audit review cancelled', 'Đã huỷ đợt rà soát nhật ký kiểm toán', 'Đã hủy rà soát Audit Trail'),
    ('controlled_copy.cancel_notice', '{{controlledCopyNumber}} - Controlled Copy Cancelled', 'Controlled copy cancelled', '{{controlledCopyNumber}} - Bản sao kiểm soát đã huỷ', 'Đã hủy bản sao kiểm soát'),
    ('controlled_copy.distribution_notice', '{{controlledCopyNumber}} - Controlled Copy Available', 'Controlled copy available', '{{controlledCopyNumber}} - Có bản sao kiểm soát', 'Có bản sao kiểm soát'),
    ('controlled_copy.expiry_notice', '{{controlledCopyNumber}} - Controlled Copy Expiry Reminder', 'Controlled copy expiring', '{{controlledCopyNumber}} - Nhắc bản sao kiểm soát sắp hết hạn', 'Bản sao sắp hết hạn'),
    ('controlled_copy.obsoleted_notice', '{{controlledCopyNumber}} - Controlled Copy Obsoleted', 'Controlled copy obsolete', '{{controlledCopyNumber}} - Bản sao kiểm soát hết hiệu lực', 'Bản sao hết hiệu lực'),
    ('controlled_copy.recall_notice', '{{controlledCopyNumber}} - Controlled Copy Recalled', 'Controlled copy recalled', '{{controlledCopyNumber}} - Bản sao kiểm soát bị thu hồi', 'Thu hồi bản sao kiểm soát'),
    ('controlled_copy.notice', 'Controlled Copy {{controlledCopyNumber}} - {{workflowAction}}', 'Controlled copy: {{workflowAction}}', 'Bản sao kiểm soát {{controlledCopyNumber}} - {{workflowAction}}', 'Bản sao kiểm soát: {{workflowAction}}'),
    ('controlled_copy.lost_or_damaged', 'Controlled Copy Reported Lost or Damaged', 'Copy lost or damaged', 'Bản sao kiểm soát được báo mất hoặc hỏng', 'Bản sao mất hoặc hỏng'),
    ('controlled_copy.distribution_failed', 'Controlled Copy Distribution Failed', 'Distribution failed', 'Phân phối bản sao kiểm soát thất bại', 'Phân phối thất bại'),
    ('controlled_copy.recall_evidence_uploaded', 'Controlled Copy Evidence Uploaded', 'Evidence uploaded', 'Đã tải bằng chứng cho bản sao kiểm soát', 'Đã tải bằng chứng'),
    ('controlled_copy.reissue_requested', 'Controlled Copy Re-issue Requested', 'Re-issue requested', 'Có yêu cầu cấp lại bản sao kiểm soát', 'Yêu cầu cấp lại'),
    ('controlled_copy.request_decided', 'Controlled Copy Request Approved', 'Copy request decided', 'Yêu cầu bản sao kiểm soát đã được duyệt', 'Đã quyết định yêu cầu'),
    ('uncontrolled_copy.request_decided', 'Uncontrolled Copy Request Decided', 'Copy request decided', 'Đã quyết định yêu cầu bản sao không kiểm soát', 'Đã quyết định yêu cầu'),
    ('document.approval_request', '{{documentNumber}} - Approval Required: {{documentTitle}}', 'Approval required', '{{documentNumber}} - Cần phê duyệt: {{documentTitle}}', 'Cần phê duyệt'),
    ('document.review_request', '{{documentNumber}} - Review Required: {{documentTitle}}', 'Review required', '{{documentNumber}} - Cần rà soát: {{documentTitle}}', 'Cần rà soát'),
    ('document.edit_online', '{{documentNumber}} - Edit Online Ready: {{documentTitle}}', 'Ready to edit online', '{{documentNumber}} - Sẵn sàng sửa trực tuyến: {{documentTitle}}', 'Sẵn sàng sửa trực tuyến'),
    ('document.publish_notice', '{{documentNumber}} - Published: {{documentTitle}}', 'Document published', '{{documentNumber}} - Đã ban hành: {{documentTitle}}', 'Đã ban hành tài liệu'),
    ('document.ready_for_publishing', '{{documentNumber}} - Ready for Publishing: {{documentTitle}}', 'Ready for publishing', '{{documentNumber}} - Sẵn sàng ban hành: {{documentTitle}}', 'Sẵn sàng ban hành'),
    ('document.ready_for_submission', 'Revision Ready for Your Review: {{documentNumber}}', 'Ready for your review', 'Bản sửa đổi chờ bạn rà soát: {{documentNumber}}', 'Chờ bạn rà soát'),
    ('document.revision_cancelled', 'Revision Cancelled: {{documentNumber}}', 'Revision cancelled', 'Bản sửa đổi đã huỷ: {{documentNumber}}', 'Đã hủy phiên bản'),
    ('document.training_required', 'Training Required: {{documentTitle}} (Revision {{revisionNumber}})', 'Training required', 'Yêu cầu đào tạo: {{documentTitle}} (bản sửa đổi {{revisionNumber}})', 'Yêu cầu đào tạo'),
    ('document.coauthor_edit_ready', '{{documentNumber}} is ready to co-edit', 'Ready to co-edit', '{{documentNumber}}: mời bạn vào cùng soạn thảo', 'Mời bạn cùng soạn thảo'),
    ('document.author_assigned', 'You are the Author of {{documentNumber}}', 'You are the Author', 'Bạn đã được chỉ định làm Tác giả tài liệu {{documentNumber}}', 'Bạn là Tác giả'),
    ('document.editing_lock_changed', 'Editing Lock or Edit-Online Link Changed', 'Editing lock changed', 'Thay đổi khoá chỉnh sửa hoặc liên kết sửa trực tuyến', 'Khóa chỉnh sửa thay đổi'),
    ('document.legacy_import_finished', 'Legacy Document Import Finished', 'Legacy import finished', 'Đã nhập xong tài liệu cũ', 'Đã nhập xong tài liệu cũ'),
    ('knowledge.share_notice', 'Knowledge Base sharing: {{actionTitle}}', 'Sharing updated', 'Chia sẻ Kho tri thức: {{actionTitle}}', 'Chia sẻ đã cập nhật'),
    ('knowledge.sharing_changed', 'Knowledge Base Sharing Changed', 'Sharing changed', 'Thay đổi chia sẻ Kho tri thức', 'Thay đổi chia sẻ'),
    ('security.object_access_rule_changed', 'Knowledge Base Share Rule Changed', 'Share rule changed', 'Thay đổi quy tắc chia sẻ Knowledge Base', 'Thay đổi quy tắc chia sẻ'),
    ('security.sod_constraint_changed', 'Segregation of Duties Constraint Changed', 'Duty rule changed', 'Thay đổi ràng buộc phân tách trách nhiệm', 'Thay đổi ràng buộc nhiệm vụ'),
    ('security.workflow_policy_changed', 'Workflow Authorization Policy Changed', 'Workflow policy changed', 'Thay đổi chính sách phân quyền quy trình', 'Thay đổi phân quyền quy trình'),
    ('security.esignature_settings_changed', 'Electronic Signature Settings Changed', 'Signature settings changed', 'Thay đổi cấu hình chữ ký điện tử', 'Thay đổi cài đặt chữ ký'),
    ('report.template_decided', 'Report Template Approved or Disabled', 'Report template decided', 'Mẫu báo cáo được phê duyệt hoặc tắt', 'Đã quyết định mẫu báo cáo'),
    ('report.type_or_property_changed', 'Report Type or Property Changed', 'Report settings changed', 'Thay đổi loại hoặc thuộc tính báo cáo', 'Thay đổi cài đặt báo cáo'),
    ('system.retention_blocked_deletion', 'Retention Blocked a Deletion', 'Deletion blocked', 'Thời hạn lưu giữ đã chặn việc xoá', 'Đã chặn việc xóa');

UPDATE notification_template_translations t
SET title = s.new_vi
FROM notification_policies p, short_titles s
WHERE t.policy_id = p.id AND p.event_code = s.event_code AND t.channel = 'IN_APP' AND t.language = 'vi' AND t.title = s.old_vi;

UPDATE notification_template_versions v
SET title = s.new_title
FROM notification_policies p, short_titles s
WHERE v.policy_id = p.id AND p.event_code = s.event_code AND v.channel = 'IN_APP' AND v.title = s.old_title;
