# Rà soát phân quyền hiện trạng (As-Is), 05/12/2026

Môi trường DEV, nhánh `main` tại `ea2286bd`. Chỉ đọc, không sửa code hay dữ liệu phân quyền. Đây là bằng chứng rà soát, không phải phê duyệt GMP.

## 1. Cách làm và giới hạn

- Truy vấn DB DEV: quyền, Permission Set, Access Profile, người dùng, SoD, policy của engine.
- Đọc code: cấu hình bảo mật, kiểm tra SoD, sửa Permission Set.
- Gọi thử 309 API đọc (GET không cần ID) và 16 đường dẫn theo ID bằng tài khoản học viên `uat31.s1.pass1` (2 quyền: `training.module.view`, `training.self.view`).

Chưa làm: thử API ghi dữ liệu, thử hai người ở các bước ký duyệt, đối chiếu menu và nút trên giao diện, đối chiếu với SOP, môi trường khác DEV.

## 2. Số liệu

| Hạng mục | Số lượng |
| --- | --- |
| Quyền | 246 |
| Permission Set đang bật / tổng | 88 / 97 |
| Access Profile đang bật | 54 |
| Luật SoD đang bật | 10 |
| Policy engine đang bật | 150 |
| Tài khoản (Active) | 6.174 (736), trong đó 5.425 Suspended |

## 3. Điểm đang đúng

- API đọc: 197 trên 309 trả 403, 37 trả 400 (thiếu tham số, chưa kết luận được), 75 trả 200.
- Danh sách tài liệu, bản sửa đổi, bản sao kiểm soát trả rỗng cho tài khoản không liên quan.
- Mở bản ghi của người khác bằng ID: tài liệu, bản sửa đổi, bản sao, audit trail, người dùng, cấu hình bảo mật, hoạt động đào tạo đều bị từ chối (403). Hai đường dẫn trả 404 nên không tính là đã kiểm.
- Không đăng nhập thì `/metadata/users` trả 403.
- Cookie đăng nhập là httpOnly, SameSite=Lax.
- Không policy nào đang bật trỏ tới một quyền không tồn tại.
- Có test bắt mọi API ghi dữ liệu phải có chốt quyền (`MutatingRouteAuthorizationGateTest`).

## 4. Phát hiện

### F1. Ai đăng nhập cũng xem được danh bạ toàn bộ người dùng kèm Access Profile (Cao)

`GET /metadata/users` trả 736 người cho tài khoản học viên. Bản phân trang `/metadata/users/paged` cho thấy các trường: `username`, `fullName`, `email`, `employeeCode`, `department`, `businessUnit`, `position`, `accessProfiles`.

Hệ quả: lộ dữ liệu cá nhân, và biết được tài khoản nào là quản trị để nhắm vào.

Đề xuất: chỉ trả `id`, họ tên, mã nhân viên, phòng ban cho ô chọn người; email và Access Profile cần quyền xem người dùng.

### F2. Sửa Permission Set không kiểm SoD và không chặn tự cấp quyền (Cao, kết luận từ đọc code, chưa thử)

SoD mức BLOCK được kiểm khi gán Access Profile, tạo hoặc cấu hình profile, và tạo người dùng (`AccessProfileService`, `UserManagementService`). `PermissionSetService.update` không gọi kiểm tra SoD, cũng không có chốt "không tự cấp quyền trọng yếu" mà `AccessProfileService` có. Thao tác này vẫn cần quyền quản lý, chữ ký điện tử và có ghi audit.

Hệ quả: người được sửa Permission Set có thể thêm quyền vào set đang gắn với chính mình, hoặc tạo cặp quyền mà SoD cấm.

Đề xuất: kiểm SoD và tự cấp quyền cho mọi người đang dùng set trước khi lưu; thử lại bằng bản sao DB.

### F3. Profile DCO gần bằng quản trị hệ thống (Cao, cần chủ hệ thống quyết)

Số quyền: ADMINISTRATOR 171, DCO 170, DOCUMENT_CONTROLLER 154. DCO có cả quản lý người dùng (tạo, xoá, đặt lại mật khẩu, đặt lại MFA), Permission Set, Access Profile, SoD, Workflow Authorization và cấu hình bảo mật. 9 tài khoản đang sửa được Permission Set.

Hệ quả: người làm kiểm soát tài liệu tự quản được quyền của chính hệ thống mình đang dùng.

Đề xuất: tách Quản trị hệ thống, Quản trị phân quyền và Kiểm soát tài liệu thành ba profile.

### F4. Luật SoD mâu thuẫn với chính các profile đang dùng (Cao)

| Luật BLOCK | Profile (không phải dữ liệu test) đã chứa cả hai quyền |
| --- | --- |
| Reviewer và Approver tài liệu | ADMINISTRATOR, DCO, DOCUMENT_CONTROLLER, QUALITY |
| Submitter và Approver tài liệu | ADMINISTRATOR, DCO, DOCUMENT_CONTROLLER |

Ở mức tài khoản còn nhiều cặp bị vi phạm khác (đào tạo, bản ghi giấy, đánh giá), chủ yếu ở `admin`, `user.a.test`, `approver.test1`.

Ở mức bản ghi, code vẫn chặn tác giả hoặc người soát xét phê duyệt bản của mình (`RevisionService`), và policy engine cấm người soạn phê duyệt ở Training và Report. Tôi chưa chạy thử.

Đề xuất: quyết định SoD áp cho cặp quyền hay chỉ cho từng bản ghi, rồi sửa luật hoặc sửa profile cho khớp.

### F5. Dữ liệu test lẫn trong dữ liệu thật (Trung bình)

- 651 tài khoản Active tên `baseline.noperm.*` (140) và `legacy.batch.noperm.*` (511), không có Access Profile, do test tích hợp để lại. Chúng vẫn xuất hiện trong danh bạ ở F1.
- Nhiều profile test (`DCV_*`, `AP_UAT_*`, `*_DEV_TEST`), một phần không được đánh dấu `test_data`.
- Một số profile `AP_UAT_*` trỏ tới Permission Set đã tắt (đã quyết giữ nguyên từ trước).

Đề xuất: trước khi dựng TEST/PROD, lập danh sách profile chuẩn và không mang dữ liệu DEV sang.

### F6. Có chức năng chưa ai làm được (Trung bình)

- Các profile `TRN_*` (QA Manager, QA Records, Department Coordinator, Employee...) đều chưa gán cho ai.
- Quyền không người Active nào có: `training.quality_manager`, `training.trainer.qualified`, `training.attendance.receive`, `reports.definition.approve_gmp`, `reports.retention.manage`, `notifications.recipient.qa_manager`, `documents.document.view_department`, `self_service.knowledge.view_all`, `security.object_rules.share_knowledge_any_department`.

Đề xuất: lập ma trận chức danh theo SOP rồi gán profile.

### F7. Một số API mở rộng hơn cần thiết (Thấp)

Tài khoản học viên đọc được: tình trạng hạ tầng (`/system/dependencies`), danh mục cấu hình tài liệu (loại tài liệu, định dạng tên, trường placeholder), `/documents/knowledge-portal/sharing/users`; và tải được file export tài liệu, bản sửa đổi, bản sao kiểm soát (khoảng 4 KB, tôi chưa mở để xác nhận chỉ có dòng tiêu đề).

Đề xuất: rà từng API xem màn nào cần, thêm quyền cho phần còn lại.

## 5. Thứ tự đề xuất

1. F1 (sửa gọn, lợi ích rõ).
2. F2 (xác nhận bằng thử trên bản sao DB, rồi sửa).
3. F3 và F4 (cần quyết định trước khi làm; ghi Decision Log).
4. F6, F5, F7.

## 6. Bằng chứng

`eqms-backend/docs/validation/evidence/authz_review_2026_12_05/`: `probe_get_low_privilege.py`, `probe_result.txt`, `probe_get_by_id.py`, `probe_by_id_result.txt`.
