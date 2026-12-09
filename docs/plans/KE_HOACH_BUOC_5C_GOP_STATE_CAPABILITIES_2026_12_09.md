# Bước 5C: gộp State Capabilities vào luật workflow (C2), hồ sơ thay đổi

Ngày 2026-12-09. Trạng thái: **C1 đã làm (giao diện). C2 bước 1 và 2 đã làm (V955). Bước 3 đến 5 chờ QA xác nhận hai điểm ở mục 4.**
Các phát hiện dưới đây đọc từ mã nguồn và từ DEV (bảng `lifecycle_state_policies`, 16 dòng).

## 1. Hiện trạng (As-Is)

| Nhóm dòng | Số dòng | Ai đọc | Ghi chú |
|---|---|---|---|
| DOCUMENT: CANCEL, OBSOLETE, REOPEN x2 | 4 | `DocumentResourceAdapter.resolvePolicy` (engine đọc qua adapter này; `DocumentMasterWorkflowAuthorizationService` chỉ gọi engine, không đọc bảng) | Cùng 4 dòng này đã có trong `workflow_action_policies` (cùng quyền, cùng trạng thái, cùng priority): hai nơi chứa một luật, dễ lệch |
| DOCUMENT_REVISION: PREVIEW (AUTHOR / PARTICIPANT x4 trạng thái) | 8 | `SecureFileAccessService` (ảnh chụp rà soát), chỉ khi `app.security.lifecycle-policy-enabled=true` (Docker đang bật) | Dữ liệu được seed bằng đúng quy tắc cứng: tác giả hoặc người tham gia luồng |
| DOCUMENT_REVISION: VIEW (EFFECTIVE, OBSOLETED, tác giả, người tham gia) | 4 | **Không ai đọc.** `LifecycleCapability.VIEW` chỉ có trong test của bộ chấm | Cấu hình chết: màn hình State Capabilities hiện như đang cấp quyền xem nhưng không có tác dụng |

Nơi khác dùng bảng: `UserManagementService` (chữ ký bộ luật), `AuditObjectRegistry`, `AuditMenuModule`, `LifecycleStatusLabels`, `AdministrativeOperationCatalog`, `PermissionReferentialIntegrityTest`.

## 2. Đã làm ở C1 (không đổi quyền thật)

- Ma trận Revision hiện 8 dòng PREVIEW (cột theo trạng thái, nhãn Author / Flow participant).
- Không hiện 4 dòng VIEW chết, để QA không tưởng chúng đang cấp quyền.

## 3. Đề xuất C2 theo thứ tự (mỗi bước một commit, mỗi bước có test trước/sau)

1. **DOCUMENT (ĐÃ LÀM, V955)**: `DocumentResourceAdapter` đọc `workflow_action_policies` (qua `WorkflowActionPolicyService.resolvePolicy`), rồi xóa 4 dòng DOCUMENT khỏi bảng cũ. Hành vi giữ nguyên vì dữ liệu hai nơi đang trùng; test so sánh trước/sau trên mọi cặp (hành động, trạng thái, loại tài liệu).
2. **VIEW (ĐÃ LÀM, V955)**: xóa 4 dòng chết và bỏ `LifecycleCapability.VIEW`. Không đổi hành vi (không ai đọc). Cần ghi vào nhật ký thay đổi vì là bản ghi cấu hình GMP.
3. **PREVIEW**: chuyển thành hành động `PREVIEW_REVIEW_SNAPSHOT` của REVISION trong `workflow_action_policies`, quan hệ "tác giả" và "người tham gia luồng"; `SecureFileAccessService` gọi engine thay cho bộ chấm cũ.
4. Bỏ cờ `lifecycle-policy-enabled`, xóa `LifecycleStatePolicyEvaluator`, `LifecycleStatePolicyService`, controller, bảng và tab State Capabilities.
5. Simulator "trước / sau cho 150 luật": API chạy hàng loạt (mỗi luật với một người giữ quyền và một người không), đối chiếu kết quả trước và sau mỗi bước trên.

## 4. Cần QA/Process Owner quyết định trước bước 3

- **Q1.** "Người tham gia luồng" hôm nay là **bất kỳ ai từng được gán** vào bản rà soát (đếm trong `revision_workflow_participants`). Quan hệ có sẵn của engine (`ASSIGNED_REVIEWER`, `ASSIGNED_APPROVER`) chỉ nhận người **đang chờ thao tác**. Muốn giữ nguyên nghĩa cũ thì phải thêm một quan hệ mới "người tham gia luồng" (đề xuất), nếu dùng quan hệ có sẵn thì người đã rà soát xong sẽ không xem được ảnh chụp nữa.
- **Q2.** Bản Obsoleted: người đọc bản đã hết hiệu lực hôm nay không được cấu hình ở đâu cả (dòng VIEW chết). Quyền xem thật là chính sách Knowledge Base và mức nhìn thấy, không phải bảng này. QA xác nhận điều đó.

## 5. Rủi ro

- GitNexus báo CRITICAL cho `DocumentResourceAdapter` theo đồ thị gọi (2801 ký hiệu bị ảnh hưởng, 1705 trực tiếp); vùng sửa thật chỉ là thân `resolvePolicy`, nhưng đây là đường quyền thật nên bước 1 phải có test hành vi trước khi sửa.
- Bước 3 và 4 đổi quyền xem tài liệu đang review (GMP): cần QA ký trước khi áp lên DEV.

## 6. Đã làm ở bước 1 và 2 (V955, 2026-12-09)

- Migration V955: mỗi dòng DOCUMENT trong `lifecycle_state_policies` (dòng mà engine đang đọc) ghi đè quyền, priority, active của dòng workflow tương ứng, hoặc thành dòng workflow mới nếu chưa có; rồi xóa 4 dòng DOCUMENT và 4 dòng VIEW. Nếu có dòng không "phẳng" (không có trạng thái, actor scope khác ANY, hoặc không có quyền) migration dừng với lỗi, không bỏ luật nào.
- `DocumentResourceAdapter` đọc `WorkflowActionPolicyService` và quan hệ của luật (giống `RevisionResourceAdapter`). Khác biệt nhỏ: luật theo loại tài liệu được ưu tiên trước luật toàn cục (như mọi adapter khác); trước đây chọn theo priority cao nhất. DEV không có luật nào theo loại tài liệu.
- Bỏ `LifecycleCapability.VIEW`; bốn test VIEW của bộ chấm bỏ, test loại tài liệu chuyển sang PREVIEW.
- Kiểm: chạy V949..V955 trên bản sao DB của DEV, với dòng state cố tình lệch (quyền, priority, dòng inactive, dòng mới) kết quả đúng; dòng AUTHOR làm migration dừng và không xóa gì. 7 lớp test đơn vị qua (12 test adapter, 2 test V955).
- **Chưa kiểm**: chạy cả bộ test Spring (dùng DB DEV, không chạy theo quy tắc của dự án) và kiểm hai tài khoản thật trên DEV (Cancel, Obsolete, Reopen Document sau khi áp V955).

## 7. Đã làm ở bước 3 và 4 (V956, V957)

- **Q1 (ai xem bản chụp đang rà soát):** chọn theo đề xuất — tác giả (AUTHOR) và người có tên trong quy trình (FLOW_PARTICIPANT). V956 tạo 4 chính sách `PREVIEW_REVIEW_SNAPSHOT` (một cho mỗi trạng thái rà soát) trên REVISION; `SecureFileAccessService` gọi engine, lỗi engine thì từ chối (fail closed).
- **Q2:** các dòng VIEW của Revision đã bỏ ở V955 (không có nơi nào đọc); không đổi hành vi.
- **V957:** xoá bảng `lifecycle_state_policies`; xoá controller, service, evaluator, entity, enum `LifecycleCapability`, tab "State Capabilities", route `state-policies`, API frontend tương ứng. Ma trận hành động chỉ đọc chính sách quy trình.
- **Phát hiện:** nhánh dữ liệu (cờ `lifecycle-policy-enabled`=true trong Docker) từng từ chối tác giả với bản chụp của bản nháp bị từ chối, nhánh cứng thì cho phép; nay engine cho phép tác giả (khớp nhánh cứng).
- **Kiểm chứng:** tsc sạch; Vitest 258 test (security-authorization, filter, i18n, global-search) đạt; 190+ test Java đơn vị liên quan đạt (không chạy bộ Spring đầy đủ). Chưa áp V956/V957 lên DEV.

## 8. Trước/sau theo số người (bước 5 còn lại)

- Chỉ đọc, dùng lại Access Explorer (`/security/access-explorer/holders`), không thêm API backend.
- Ngăn chi tiết của ma trận: dòng "Người đang có quyền này: N đang hoạt động" kèm liên kết tới danh sách người.
- Form chính sách (sửa): dưới ô quyền, "Trước: N người có quyền cũ. Sau thay đổi này: M."; thêm/sao chép chỉ hiện số hiện tại.
- Chỉ hiện cho người có `settings.user.view`. Số đếm là người giữ quyền, chưa tính điều kiện theo từng hồ sơ (quan hệ, phạm vi), việc đó Simulator đã làm theo từng hồ sơ cụ thể.
