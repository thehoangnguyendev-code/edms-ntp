# Luồng Review/Approve: Yêu cầu đào tạo, Ma trận, Mẫu báo cáo (yêu cầu của owner 2026-12-13)

## Quyết định của owner
- Ma trận: một bước Review (Draft → Pending Review → Effective). Người Review dùng quyền `training.matrix.approve`.
- Mẫu báo cáo: chỉ người tạo mẫu được sửa, nộp, Upgrade, Discard; quản trị chuyển chủ mẫu được (kèm lý do).
- Ô "Quản lý cấp cao" trên user là nguồn duy nhất; user phải có Position.

## A. Yêu cầu đào tạo
- [x] A1 4 trạng thái Draft → Pending Review → Pending Approval → Effective; Reject về Draft; ký điện tử; giống Revision.
- [x] A2 Quyền `training.requirement.review` (AP_QA_MANAGER, TRN_QA_MANAGER); bỏ cặp BLOCK prepare/approve.
- [x] A3 Chỉ người có tên trong flow được thao tác; người đã ở vai này không có trong danh sách vai sau.
- [x] A4 Chọn Reviewer / Approver: UI và thông tin giống ReviewersTab / ApproversTab.
- [x] A5 "Submit for Review", "Complete Review", "Complete Approval", "Reject".
- [x] A6 Menu Review Requirement / Approve Requirement; tiêu đề + breadcrumb New / Edit / Review / Approve / Details.
- [x] A7 Link thông báo, task chờ tôi, sidebar count đi đúng màn.

## B. Ma trận đào tạo
- [x] B1 "New Training Matrix" ▾ For Department / For Senior Management Positions.
- [x] B2 Matrix phòng ban lấy Department của người tạo; không sửa/tạo/upgrade chéo phòng.
- [x] B3 Ô "Senior Management" trên user (tạo/sửa), nối với danh sách tạo ma trận cấp cao.
- [x] B4 Chọn Reviewer; "Submit for Review"; "Complete Review" / "Reject".
- [x] B5 Menu Edit / Upgrade / Review Matrix; tiêu đề New / Edit / Upgrade / Review / Details.

## C. Mẫu báo cáo
- [x] C1 Chủ mẫu (owner) + Transfer Owner.
- [x] C2 Menu Approve Report Template; màn riêng với Complete Approval / Reject (ký).
- [x] C3 Edit và Upgrade mở màn "Edit Report Template"; View Details mới vào Details.
- [x] C4 Discard hiển thị "Closed - Cancelled" và thấy trong danh sách.
- [x] C5 Tab Signatures (giống SignaturesTab) và Audit Trail trong phạm vi mẫu.

## D. Phân quyền
- [x] D1 Không tick được đồng thời hai phía của cặp BLOCK (Permission Set, Access Profile).

## E. Kiểm thử và hồ sơ
- [x] E1 Test backend (đúng luồng + bị từ chối), test web.
- [x] E2 Chạy thật trên bản sao DB (backend :5100, web :3112), chụp màn hình từng bước.
- [x] E3 Decision Log, change record.

## Không làm trong lượt này
Các mục còn lại của artifact (gán hồ sơ bị chặn oan, khóa sáu cờ, …). Obsolete thủ công cho mẫu báo cáo: đã làm ở đợt bổ sung bên dưới.

## Đợt bổ sung (13/12/2026)

- [x] Mẫu báo cáo: Cancel chỉ khi Draft chưa từng hiệu lực, Obsolete khi đã Effective; 2 quyền riêng, ký điện tử, Audit Trail, thông báo. Disable giữ nguyên (bật lại được).
- [x] Chữ ký ma trận đào tạo đổi thành "Training Matrix Reviewed".
- [x] Người chỉ có quyền phê duyệt thấy danh sách Report Type ở All Revisions.
- [x] Mẫu đang Pending Approval không còn bị Save đưa về Draft.

Quyết định: Decision Log `TEMPLATE-END-OF-LIFE-2026-12-13`.
