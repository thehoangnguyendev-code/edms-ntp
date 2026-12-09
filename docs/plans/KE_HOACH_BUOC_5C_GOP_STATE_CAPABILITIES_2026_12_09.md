# Bước 5C: gộp State Capabilities vào luật workflow (C2), hồ sơ thay đổi

Ngày 2026-12-09. Trạng thái: **C1 đã làm (chỉ giao diện). C2 chưa làm, chờ QA xác nhận hai điểm bên dưới.**
Các phát hiện dưới đây đọc từ mã nguồn và từ DEV (bảng `lifecycle_state_policies`, 16 dòng).

## 1. Hiện trạng (As-Is)

| Nhóm dòng | Số dòng | Ai đọc | Ghi chú |
|---|---|---|---|
| DOCUMENT: CANCEL, OBSOLETE, REOPEN x2 | 4 | `DocumentResourceAdapter.resolvePolicy`, `DocumentMasterWorkflowAuthorizationService` | Cùng 4 dòng này đã có trong `workflow_action_policies` (cùng quyền, cùng trạng thái, cùng priority): hai nơi chứa một luật, dễ lệch |
| DOCUMENT_REVISION: PREVIEW (AUTHOR / PARTICIPANT x4 trạng thái) | 8 | `SecureFileAccessService` (ảnh chụp rà soát), chỉ khi `app.security.lifecycle-policy-enabled=true` (Docker đang bật) | Dữ liệu được seed bằng đúng quy tắc cứng: tác giả hoặc người tham gia luồng |
| DOCUMENT_REVISION: VIEW (EFFECTIVE, OBSOLETED, tác giả, người tham gia) | 4 | **Không ai đọc.** `LifecycleCapability.VIEW` chỉ có trong test của bộ chấm | Cấu hình chết: màn hình State Capabilities hiện như đang cấp quyền xem nhưng không có tác dụng |

Nơi khác dùng bảng: `UserManagementService` (chữ ký bộ luật), `AuditObjectRegistry`, `AuditMenuModule`, `LifecycleStatusLabels`, `AdministrativeOperationCatalog`, `PermissionReferentialIntegrityTest`.

## 2. Đã làm ở C1 (không đổi quyền thật)

- Ma trận Revision hiện 8 dòng PREVIEW (cột theo trạng thái, nhãn Author / Flow participant).
- Không hiện 4 dòng VIEW chết, để QA không tưởng chúng đang cấp quyền.

## 3. Đề xuất C2 theo thứ tự (mỗi bước một commit, mỗi bước có test trước/sau)

1. **DOCUMENT**: `DocumentResourceAdapter` và `DocumentMasterWorkflowAuthorizationService` đọc `workflow_action_policies` (qua `WorkflowActionPolicyService.resolvePolicy`), rồi xóa 4 dòng DOCUMENT khỏi bảng cũ. Hành vi giữ nguyên vì dữ liệu hai nơi đang trùng; test so sánh trước/sau trên mọi cặp (hành động, trạng thái, loại tài liệu).
2. **VIEW**: xóa 4 dòng chết và bỏ `LifecycleCapability.VIEW`. Không đổi hành vi (không ai đọc). Cần ghi vào nhật ký thay đổi vì là bản ghi cấu hình GMP.
3. **PREVIEW**: chuyển thành hành động `PREVIEW_REVIEW_SNAPSHOT` của REVISION trong `workflow_action_policies`, quan hệ "tác giả" và "người tham gia luồng"; `SecureFileAccessService` gọi engine thay cho bộ chấm cũ.
4. Bỏ cờ `lifecycle-policy-enabled`, xóa `LifecycleStatePolicyEvaluator`, `LifecycleStatePolicyService`, controller, bảng và tab State Capabilities.
5. Simulator "trước / sau cho 150 luật": API chạy hàng loạt (mỗi luật với một người giữ quyền và một người không), đối chiếu kết quả trước và sau mỗi bước trên.

## 4. Cần QA/Process Owner quyết định trước bước 3

- **Q1.** "Người tham gia luồng" hôm nay là **bất kỳ ai từng được gán** vào bản rà soát (đếm trong `revision_workflow_participants`). Quan hệ có sẵn của engine (`ASSIGNED_REVIEWER`, `ASSIGNED_APPROVER`) chỉ nhận người **đang chờ thao tác**. Muốn giữ nguyên nghĩa cũ thì phải thêm một quan hệ mới "người tham gia luồng" (đề xuất), nếu dùng quan hệ có sẵn thì người đã rà soát xong sẽ không xem được ảnh chụp nữa.
- **Q2.** Bản Obsoleted: người đọc bản đã hết hiệu lực hôm nay không được cấu hình ở đâu cả (dòng VIEW chết). Quyền xem thật là chính sách Knowledge Base và mức nhìn thấy, không phải bảng này. QA xác nhận điều đó.

## 5. Rủi ro

- GitNexus báo CRITICAL cho `DocumentResourceAdapter` theo đồ thị gọi (2801 ký hiệu bị ảnh hưởng, 1705 trực tiếp); vùng sửa thật chỉ là thân `resolvePolicy`, nhưng đây là đường quyền thật nên bước 1 phải có test hành vi trước khi sửa.
- Bước 3 và 4 đổi quyền xem tài liệu đang review (GMP): cần QA ký trước khi áp lên DEV.
