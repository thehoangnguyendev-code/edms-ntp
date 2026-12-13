# Kế hoạch: Lỗi thời (Obsolete) Bài kiểm tra Đào tạo thay cho Xoá

> Trạng thái: **chờ duyệt**, chưa sửa code. Khi thực hiện dùng superpowers:executing-plans, làm lần lượt từng việc.

**Mục tiêu:** không bài kiểm tra nào bị xoá khỏi hệ thống. Thao tác "Xoá bản nháp" được thay bằng "Lỗi thời", và bài đang Hiệu lực cũng ngừng sử dụng được.

**Cách làm:** giữ nguyên 4 trạng thái hiện có (`DRAFT`, `PENDING_APPROVAL`, `EFFECTIVE`, `OBSOLETED`), thêm một thao tác `OBSOLETE` và chặn xoá ở cơ sở dữ liệu.

**Công nghệ:** Spring Boot (`TrainingAssessmentLibraryService`, JdbcTemplate), Flyway, React, Vitest, JUnit.

## 1. Cần bạn quyết định

Kế hoạch dưới đây viết theo phương án đề xuất (A).

| # | Câu hỏi | A (đề xuất) | B |
|---|---|---|---|
| Q1 | Bản nháp không dùng nữa thành trạng thái gì? | `OBSOLETED`, giữ số và nội dung | Thêm trạng thái "Đã huỷ" riêng cho bản chưa từng hiệu lực |
| Q2 | Có cho Lỗi thời bài đang Hiệu lực mà không có bản thay thế? | Có: quyền `training.assessment.approve`, bắt buộc lý do và chữ ký điện tử | Không, chỉ lỗi thời khi bản mới được phê duyệt |
| Q3 | Bài đang Chờ phê duyệt? | Phải Trả về Bản nháp trước | Cho lỗi thời thẳng |
| Q4 | Hoạt động đào tạo đang dùng bài đó? | Vẫn cho lỗi thời: hoạt động giữ bản sao riêng, hộp xác nhận ghi rõ số hoạt động | Chặn cho đến khi các hoạt động kết thúc |

Q2 là quy tắc GMP mới, cần QA xác nhận (`PENDING_DECISION` trong Decision Log).

## 2. Ai lỗi thời được gì

| Trạng thái | Người được làm | Yêu cầu |
|---|---|---|
| Bản nháp | Người được quản lý bài đó (`manage` với bài mình tạo, hoặc `manage_all`) | Lý do |
| Chờ phê duyệt | Không ai | |
| Hiệu lực, không có bản nháp hay bản chờ duyệt cùng số | `training.assessment.approve` | Lý do và chữ ký điện tử |
| Đã lỗi thời | Không ai | Chỉ xem |

## 3. Hiện trạng liên quan

- Chỉ bản nháp xoá được, và là xoá thật (`deleteInner`); Audit Trail còn lại, bản ghi thì mất.
- `OBSOLETED` hiện chỉ xảy ra tự động khi bản mới được phê duyệt.
- **Lỗi sẽ phát sinh nếu chỉ đổi Xoá thành Lỗi thời:** Nâng cấp từ bản `1.0.0` luôn tạo `1.0.1`. Nếu `1.0.1` đã lỗi thời và vẫn nằm trong bảng, lần nâng cấp sau trùng số (`ux_training_assessment_code_revision`) và báo lỗi. Số mới phải là `1.0.2`.
- Thanh tiến trình đang coi mọi bản lỗi thời là đã đi qua "Hiệu lực"; bản nháp bị lỗi thời sẽ hiển thị sai.
- Bản nháp đã xoá trước đây không khôi phục được.

## Ràng buộc chung

- Mã máy dùng `OBSOLETE` / `OBSOLETED`; không dùng chữ đã dịch làm giá trị.
- Chữ tiếng Việt: "Lỗi thời" cho thao tác, "Đã lỗi thời" cho trạng thái (đúng như thanh tiến trình).
- Test backend chạy trên Testcontainers, không chạm DB DEV.
- Trước khi sửa mỗi hàm chạy GitNexus impact; trước khi commit chạy detect-changes.

## Trường hợp dễ sót

1. Hai người cùng lúc: một người Lỗi thời bản Hiệu lực, người kia Nâng cấp. Chỉ một thao tác thành công (khoá `for update` trên cùng hàng). Test ở Việc 2.
2. Gọi lại API `/delete` cũ: phải trả 404, không xoá. Test ở Việc 2.
3. Hoạt động đang mở màn chọn bài rồi bài bị lỗi thời: `choose` trả `TRAINING_ASSESSMENT_NOT_APPROVED` (đã có sẵn). Test ở Việc 2.
4. Đào tạo lại từ hoạt động dùng bài đã lỗi thời: sao chép file từ hoạt động cũ, không chọn lại (đã có sẵn trong `copyContent`). Test ở Việc 2.
5. Lỗi thời bản nháp `0.0.1` duy nhất của một số: số đó dừng hẳn, không cấp lại. Test ở Việc 2.

## Việc 1: Cơ sở dữ liệu

**File:** tạo `eqms-backend/src/main/resources/db/migration/V985__training_assessment_obsolete.sql` (lấy số kế tiếp còn trống nếu phiên khác đã dùng V985).

- Thêm cột `obsoleted_by UUID REFERENCES app_users(id)`, `obsoleted_at TIMESTAMPTZ`, `obsolete_reason VARCHAR(2000)`, `obsolete_signature_id UUID`.
- Trigger chặn `DELETE` trên `training_assessment_defs`, và chặn sửa hàng đã `OBSOLETED` (`ERRCODE '0LPTR'`, theo mẫu trong `V666`).
- Thêm nghĩa chữ ký `TRAINING_ASSESSMENT_OBSOLETED` = "Training Assessment Obsoleted".
- Chính sách quy trình (Workflow Authorization): đổi `DELETE|DRAFT` thành `OBSOLETE|DRAFT` (giữ quan hệ `CAN_MANAGE`), thêm `OBSOLETE|EFFECTIVE` với quyền `training.assessment.approve`.

**Test** (`TrainingAssessmentObsoleteTest`): `DELETE` trực tiếp bị từ chối; `UPDATE` một hàng `OBSOLETED` bị từ chối.

## Việc 2: Backend

**File:** sửa `TrainingAssessmentLibraryService`, `TrainingAssessmentLibraryController`, `WorkflowActionDefaultPolicyRegistry`, `TrainingWorkflows`.

**Giao diện:**
- `record ObsoleteRequest(String reason, String signatureToken)`
- `Map<String,Object> obsolete(UserAccount actor, UUID id, ObsoleteRequest request)`
- `POST /assessments/{id}/obsolete`; bỏ `POST /assessments/{id}/delete`, bỏ `delete`/`deleteInner`.
- `static String nextDraftRevision(String effectiveRevision, List<String> used)`
- `static WorkflowProgressResponse assessment(String status, boolean wasEffective)`
- Quyền hiển thị: `capabilities.obsolete` và `actions.obsolete` thay cho `delete`.
- Audit `TRAINING_ASSESSMENT_OBSOLETED`, ghi trạng thái cũ, mới và lý do.
- Lỗi mới: `TRAINING_ASSESSMENT_CANNOT_OBSOLETE` (409).
- Khi phê duyệt bản mới, bản cũ cũng ghi `obsoleted_by`, `obsoleted_at`, lý do "Replaced by revision X".

**Test:**
- `obsoleteDraft_keepsRowAndItems`: trạng thái `OBSOLETED`, số dòng không đổi, có audit.
- `obsoleteEffective_requiresSignatureAndApprovePermission`: thiếu chữ ký → `TRAINING_SIGNATURE_REQUIRED`; chỉ có `manage` → bị từ chối.
- `obsoletePending_isRefused`, `obsoleteEffective_withOpenDraft_isRefused`.
- `upgradeAfterObsoletedDraft_takesNextNumber`: đã có `1.0.0` và `1.0.1` lỗi thời → tạo `1.0.2`, phê duyệt thành `2.0.0`.
- `workflow_obsoletedDraft_didNotPassEffective`.
- Các trường hợp 1 đến 5 ở mục "Trường hợp dễ sót".

## Việc 3: Giao diện

**File:** sửa `api/trainingActivities.ts`, `TrainingAssessmentDetailView.tsx`, `TrainingAssessmentListView.tsx`, `i18n/catalog.ts` và test của hai màn hình.

**Giao diện:** `trainingAssessmentsApi.obsolete(id, { reason, signatureToken? })` thay cho `remove`.

- Nút "Lỗi thời" (đỏ) ở **cuối trang**, đúng vị trí "Xoá bản nháp" hiện nay; menu dòng của danh sách đổi tương tự.
- Bản nháp: hộp nhập lý do. Bản Hiệu lực: `ESignatureModal` kèm lý do và số hoạt động đang dùng.
- Sau khi lỗi thời: ở lại trang chi tiết (chỉ xem), hiện "Người lỗi thời", thời điểm và lý do.
- Sửa câu lỗi `TRAINING_ASSESSMENT_NOT_DRAFT` (đang nhắc đến "deleted").

**Test:** `capabilities.obsolete` hiện nút, không còn chữ "Delete Draft"; nút xác nhận bị khoá khi chưa có lý do; bản Hiệu lực mở chữ ký và gửi `{ reason, signatureToken }`.

## Việc 4: Ghi nhận

- Change record `eqms-backend/docs/validation/TRAINING_ASSESSMENT_OBSOLETE_CHANGE_RECORD.md`, nêu Q1 đến Q4 đã chốt.
- Chạy toàn bộ test backend và frontend, build lại DEV, kiểm tra màn hình bằng tài khoản thử.

## Ngoài phạm vi

Các chỗ khác còn "xoá bản nháp" (Ma trận Đào tạo và các module khác) chưa nằm trong kế hoạch này.
