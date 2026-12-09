# Task 1: bằng chứng cho 10 quyền "nghi không dùng" (09/12/2026)

Nguồn: grep `eqms/src` + `eqms-backend/src` (danh sách file: `raw_refs.txt`), đọc mã, truy vấn chỉ đọc DB DEV (số Permission Set và số người dùng đang giữ).
Kết luận chỉ là bằng chứng kỹ thuật; quyết định xóa thuộc chủ hệ thống (D6) và QA.

| Quyền | Permission Set | Người giữ | Có chỗ chặn thật ở server/FE? | Ghi chú | Kết luận |
| --- | --- | --- | --- | --- | --- |
| `settings.publishing_template.view` | 7 | 8 | Không (chỉ catalogue, migration) | Bản đang dùng là `documents.admin.publishing_templates.*` | **KHÔNG DÙNG ở runtime**, đang được giữ |
| `settings.publishing_template.manage` | 7 | 8 | Không | như trên | **KHÔNG DÙNG ở runtime**, đang được giữ |
| `settings.controlled_copy_policy.view` | 7 | 8 | Không: `ControlledCopyPlaceholderFieldService.java:51` chỉ là chú thích | Bản đang dùng là `documents.admin.controlled_copies_policy.*` | **KHÔNG DÙNG ở runtime**, đang được giữ |
| `settings.controlled_copy_policy.manage` | 7 | 8 | Không | như trên | **KHÔNG DÙNG ở runtime**, đang được giữ |
| `documents.admin.manage` | 9 | 8 | Không: `SettingsUserController.java:356` là chú thích; mã chặn thật dùng `documents.admin.manage_workflow_roles` | Quyền "bao trùm" cũ (V407, V417, V420) | **KHÔNG DÙNG ở runtime**, đang được giữ; có hai test nhắc tên (`RecordVisibilityModeTest`, `WorkflowRolesCatalogParityTest`) cần xem trước khi xóa |
| `training.admin.requirement_templates.view` | 9 | 11 | Không có route hay màn dùng; V462 cấp sẵn cho "màn sắp có" | `TrainingAdministrationPermissionTest` kiểm danh sách mã này | **KHÔNG DÙNG ở runtime**, nhưng có test giữ nó |
| `training.admin.quiz.view` | 9 | 11 | như trên | như trên | như trên |
| `training.admin.curriculums.view` | 9 | 11 | như trên | như trên | như trên |
| `training.assignment.manage` | 2 | 3 | Không chặn API nào | **Có dùng**: luật SoD V802 "Assign vs Close Training Activity" (`training.assignment.manage` ≠ `training.activity.close`) và `SodSeedV802MigrationTest` | **DÙNG (qua SoD).** Không xóa; luật SoD này đang so sánh một quyền không chặn gì |
| `training.session.manage` | 2 | 3 | Không | Chỉ có seed V115 và bảng phụ thuộc quyền | **KHÔNG DÙNG ở runtime**, đang được giữ |

## Điều rút ra

1. Con số "10 quyền không có tác dụng" trong trang kế hoạch cần sửa: **9 quyền không chặn gì ở runtime, 1 quyền (`training.assignment.manage`) đang được luật SoD dùng**.
2. Cả 10 quyền đang nằm trong Permission Set của người dùng thật (3 đến 11 người). Xóa không chỉ là dọn danh mục mà **gỡ quyền khỏi các bộ quyền đó**. Người giữ không mất chức năng nào (không gì chặn bằng chúng), nhưng màn Access Profile của họ sẽ đổi.
3. `training.admin.requirement_templates/quiz/curriculums.view` gắn với màn "sắp có" và có test; nếu các màn đó sẽ không bao giờ được làm thì xóa cùng test, ngược lại giữ.
4. Luật SoD V802 "Assign vs Close" so sánh `training.assignment.manage` với `training.activity.close`, nhưng không API nào kiểm `training.assignment.manage`: luật này **vô hiệu trên thực tế** nếu quyền không gắn với thao tác thật. Cần QA chọn quyền thật cho luật này (ví dụ `training.activity.organize`) hay bỏ luật.

## Đề xuất cho Task 6 (chờ chủ hệ thống xác nhận)

- Xóa: 4 quyền `settings.publishing_template.*`, `settings.controlled_copy_policy.*`; `documents.admin.manage`; `training.session.manage` (sau khi xem hai test nhắc `documents.admin.manage`).
- Hoãn quyết: 3 quyền `training.admin.*.view` (phụ thuộc kế hoạch cho các màn "sắp có") và `training.assignment.manage` (phụ thuộc quyết định về luật SoD).

## 9 quyền chưa ai giữ (không gán trong task này)

`training.quality_manager`, `training.trainer.qualified`, `training.attendance.receive`, `reports.definition.approve_gmp`, `reports.retention.manage`, `notifications.recipient.qa_manager`, `self_service.knowledge.view_all`, `security.object_rules.share_knowledge_any_department`, `documents.document.view_department`. Hồ sơ nên giữ: theo `ACCESS_PROFILE_MATRIX_PROPOSAL_2026_12_09.xlsx`; việc gán là cấu hình do QA duyệt.
