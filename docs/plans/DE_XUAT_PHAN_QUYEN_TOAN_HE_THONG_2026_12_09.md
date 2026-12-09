# Đề xuất phân quyền toàn hệ thống (09/12/2026)

Trạng thái: **đề xuất, chờ chủ hệ thống quyết**. Chưa đổi code hay dữ liệu. Không phải phê duyệt GMP.

## 0. Phương án đề xuất sau khi quét toàn bộ chức năng

**Tách hai khu vực: nơi đọc và nơi làm việc. Giữ mô hình thao tác hiện tại (quyền + quan hệ + trạng thái).**

- Đọc tài liệu hiệu lực: Knowledge Base. Muốn mọi người đọc được hết thì đặt Document Properties > Knowledge Base Visibility = **Everything**. Chế độ này đã có sẵn, không phải sửa code.
- Làm việc với tài liệu (nháp, rà soát, phê duyệt): Document Control, giữ như hiện nay.
- Training và các module khác: giữ, chỉ sửa chỗ lệch ở mục 3.
- Điểm cần quyết: với chế độ Everything không giấu được tài liệu nào với người có quyền Knowledge Base. Nếu có tài liệu mật thì dùng chế độ Sharing hoặc Own Business Unit.

### Chức năng nào cho thấy bản ghi nào (đọc từ code)

| Chức năng | Thấy gì |
| --- | --- |
| Documents, Revisions, Copies | Có tên trong luồng; phòng ban hoặc tất cả nếu profile được tick |
| Online Records | Quyền xem hoặc quản lý: tất cả; không có: bản ghi mình được giao cập nhật hoặc ký |
| Scanned Records | Có quyền thì thấy tất cả |
| Knowledge Base | Tài liệu hiệu lực theo chế độ: phòng ban (mặc định), đơn vị, tất cả, chia sẻ |
| Training Management | Của mình / phòng ban / tất cả, cộng hoạt động có tên (mục 3) |
| Reports | Lần chạy của mình hoặc tất cả |
| Audit Trail, Backup, Security, các màn Administration | Có quyền thì thấy tất cả |
| Notifications, Preferences, Dashboard | Của chính người dùng |

### Phát hiện thêm khi quét 1.060 API (569 API đọc)

| # | Vấn đề | Bằng chứng |
| --- | --- | --- |
| 8 | `GET /security/eligible-users?permissionCode=...` không kiểm tra quyền: ai đăng nhập cũng hỏi được ai giữ quyền nào, kèm email | `SecurityEligibleUsersController`; màn chọn người tham gia đang dùng |
| 9 | `/prompt-specs` (xem, tạo, chạy) không thấy kiểm tra quyền; giao diện không có chỗ nào gọi | `PromptSpecificationController`, `PromptSpecificationService` |

Kết luận 8 và 9 từ đọc code, chưa gọi thử. Số 8 sửa cùng số 1. Số 9: đề xuất gỡ.

## 1. Cách đọc phân quyền của hệ thống

Mọi thao tác chỉ cần trả lời 4 câu:

| Câu hỏi | Nơi quyết định | Màn cấu hình |
| --- | --- | --- |
| Được làm gì? | Quyền trong Access Profile | Access Profiles |
| Trên bản ghi nào? | Tên trong bản ghi, phòng ban, hoặc "tất cả" | Access Profiles (mức nhìn thấy) |
| Lúc nào? | Trạng thái của bản ghi | Workflow Authorization |
| Ai không được? | Người đã làm bước trước (✕) | Workflow Authorization, Segregation of Duties |

Bốn điều kiện phải cùng đạt. Phụ lục A liệt kê đủ hành động có trạng thái.

## 2. Mức nhìn thấy theo module (đề xuất)

| Module | Mức | So với hiện tại |
| --- | --- | --- |
| Document Control | Có tên trong luồng / phòng ban / tất cả | Giữ |
| Training Management | Của tôi / phòng ban / tất cả, cộng bản ghi có tên mình | Giữ, sửa 1 chỗ (mục 3) |
| Reports | Lần chạy của mình / tất cả | Giữ |
| Knowledge Base | Theo chia sẻ của trưởng đơn vị | Giữ |
| Audit Trail, Backup, các màn Administration | Không chia mức: có quyền thì vào | Giữ |

## 3. Training Management: không nên làm y hệt Document Control

**Đề xuất: giữ mức phòng ban làm nền, coi "có tên trong luồng" là phần cộng thêm.**

Lý do: Training Matrix, Training Requirements, Compliance, Training Records là trách nhiệm của phòng ban. Phần lớn không có "người trong luồng". Nếu chỉ cho thấy khi có tên, trưởng đơn vị sẽ không thấy tình trạng đào tạo của người trong phòng.

| Người | Thấy gì (code hiện tại) |
| --- | --- |
| Học viên (`training.self.view`) | My Tasks, My Records: chỉ của mình |
| Người có quyền xem, không có `training.scope.all` | Dữ liệu của phòng ban mình |
| Trưởng phòng ban | Thêm hoạt động có người của phòng mình tham gia |
| Giảng viên, người phê duyệt, người chốt danh sách của một hoạt động | Mở được hoạt động đó dù khác phòng |
| Người có `training.scope.all` | Tất cả phòng ban |

**Chỗ lệch cần sửa:** người "có tên trong luồng" mở được chi tiết hoạt động (`TrainingActivityService.visible`), nhưng danh sách Training Activities không hiện hoạt động đó, vì bộ lọc danh sách chỉ xét phòng ban và trưởng phòng ban (`TrainingActivityService`, dòng 173–179). Danh sách còn đòi `training.activity.view`. Người đó chỉ đến được qua My Tasks, thông báo hoặc liên kết. Kết luận từ đọc code, chưa chạy bằng tài khoản thật. Sửa nhỏ, nhưng GitNexus báo vùng này CRITICAL nên cần test phủ định đi kèm.

Ma trận, yêu cầu đào tạo và các bước ký khác không bị lệch: người được chọn ký bắt buộc đã thuộc phạm vi (`TrainingApprovalService.eligible`).

## 4. Các màn Administration

Không chia mức nhìn thấy. Mỗi màn hai quyền: **Xem** và **Quản lý**. Thay đổi quan trọng có chữ ký điện tử và Audit Trail như hiện nay.

Gom theo người phụ trách (đề xuất của tôi, cần bạn và QA xác nhận):

| Người phụ trách | Màn |
| --- | --- |
| Quản trị hệ thống (IT) | System Administration/Configuration, Backup & Restore, Dictionaries |
| Quản trị phân quyền | Users, Access Profiles, Permission Sets, Workflow Authorization, SoD, Access Review |
| DCO | Document Administration |
| QA đào tạo | Training Administration |
| QA báo cáo | Report Administration |

Điểm quan trọng nhất: hiện DCO gần bằng quản trị hệ thống (rà soát 05/12, F3). Nên tách ba nhóm đầu thành ba profile.

## 5. Những chỗ đang rối hoặc hở

| # | Vấn đề | Mức | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Ai đăng nhập cũng lấy được danh sách người dùng kèm email, Access Profile | Cao | Rà soát 05/12 (F1), code chưa đổi |
| 2 | Sửa Permission Set không kiểm tra tách nhiệm vụ, tự cấp quyền | Cao | Đọc code (F2), chưa thử |
| 3 | DCO gần bằng quản trị hệ thống | Cao | F3 |
| 4 | Luật SoD mức BLOCK trái với profile đang dùng | Cao | F4 |
| 5 | Danh sách hoạt động đào tạo thiếu bản ghi có tên mình | Trung bình | Mục 3 |
| 6 | Quyền tick vào không có tác dụng | Trung bình | Bảng dưới |
| 7 | 55 Access Profile, 16 không có người Active; 9 quyền không ai giữ; mức "phòng ban" của Document Control chưa ai dùng | Trung bình | DB DEV |

Quyền không thấy server, policy hay menu dùng tới (kiểm tra lại từng cái trước khi xóa):

- `settings.publishing_template.view`, `.manage`: bản dùng thật là `documents.admin.publishing_templates.*`.
- `settings.controlled_copy_policy.view`, `.manage`: bản dùng thật là `documents.admin.controlled_copies_policy.*`.
- `documents.admin.manage`
- `training.admin.curriculums.view`, `training.admin.quiz.view`, `training.admin.requirement_templates.view`
- `training.assignment.manage`, `training.session.manage`

Lưu ý khi đọc Phụ lục A: `documents.workspace.manage` là quyền "gộp", dùng cho Publish, Obsolete Document, hủy bản nháp. Ai được tick quyền này làm được nhiều việc lớn.

## 6. Thứ tự đề xuất

1. **Vá và dọn (nhỏ, ít quyết định):** mục 1, 2, 5, 6.
2. **Chốt bộ profile:** duyệt `eqms-backend/docs/plans/ACCESS_PROFILE_MATRIX_PROPOSAL_2026_12_09.xlsx`, quyết mục 3 và 4, ghi Decision Log.
3. **Dễ hiểu hơn:** trong Access Profile, hiện một bản tóm tắt bằng lời "làm được gì, thấy gì" cho từng module.
4. **Kiểm chứng:** chạy kịch bản hai người thật cho các bước ký của Document Control và Training.

## 7. Phạm vi đã quét

- Toàn bộ policy đang bật, 244 quyền (đối chiếu với toàn bộ mã Java và TypeScript), menu, 55 profile trên DB DEV.
- Đọc kỹ: phần giới hạn người xem của Document Control và Training.
- Không đọc từng dòng của mọi module. Reports, Backup, Audit Trail dựa trên quyết định 20/11 và rà soát 05/12.
- Chưa đăng nhập thử bằng tài khoản nào.

## Phụ lục A. Ai làm gì, ở trạng thái nào (policy đang bật trên DEV)

Tên trong cột cuối là mã quan hệ của hệ thống. Một số bước ký còn có thêm kiểm tra trong code.

### AUDIT_REVIEW_CAMPAIGN

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | IN_PROGRESS | audit.review.manage | — |
| COMPLETE | IN_PROGRESS | audit.review.manage | — |
| DECIDE_ITEM | IN_PROGRESS | audit.review.manage | — |

### CONTROLLED_COPY

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL_REQUEST | READY_FOR_DISTRIBUTION | documents.controlled_copy.cancel_request | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| DISTRIBUTE_COPY | READY_FOR_DISTRIBUTION | documents.controlled_copy.distribute | — |
| DOWNLOAD_FILE | DISTRIBUTED | documents.controlled_copy.download_file | OWNER, PERMISSION_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT |
| EXPIRE_COPY | DISTRIBUTED, READY_FOR_DISTRIBUTION | documents.controlled_copy.expire | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| PREVIEW_FILE | DISTRIBUTED, READY_FOR_DISTRIBUTION | documents.controlled_copy.view_file | OWNER, PERMISSION_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT |
| PRINT_COPY | DISTRIBUTED, READY_FOR_DISTRIBUTION | documents.controlled_copy.print | PERMISSION_DOCUMENTS_CONTROLLED_COPY_PRINT |
| RECALL_COPY | DISTRIBUTED, READY_FOR_DISTRIBUTION | documents.controlled_copy.recall | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| REPLACE_LOST_DAMAGED | OBSOLETED | documents.controlled_copy.replace_lost_damaged | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| REPORT_LOST_DAMAGED | DISTRIBUTED | documents.controlled_copy.report_lost_damaged | PERMISSION_DOCUMENTS_CONTROLLED_COPY_REPORT_LOST_DAMAGED |
| REQUEST_COPY | EFFECTIVE | documents.controlled_copy.request | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT |
| UPLOAD_EVIDENCE | OBSOLETED | documents.controlled_copy.upload_evidence | PERMISSION_DOCUMENTS_CONTROLLED_COPY_UPLOAD_EVIDENCE |
| VIEW_COPY | DISTRIBUTED, READY_FOR_DISTRIBUTION | documents.controlled_copy.view | OWNER, PERMISSION_DOCUMENTS_WORKSPACE_MANAGE, RECIPIENT |

### CONTROLLED_COPY_BATCH

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL_REQUEST | READY_FOR_DISTRIBUTION | documents.controlled_copy.cancel_request | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| DISTRIBUTE_BATCH | READY_FOR_DISTRIBUTION | documents.controlled_copy.distribute | — |
| RECALL_BATCH | DISTRIBUTED | documents.controlled_copy.recall | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |

### DOCUMENT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | DRAFT | documents.document.cancel | — |
| OBSOLETE | ACTIVE | documents.workspace.manage | — |
| REOPEN | CLOSED_CANCELLED, OBSOLETED | documents.document.reopen | — |
| UPDATE_METADATA | DRAFT | documents.document.update_metadata | — |

### REVISION

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | DRAFT | documents.workspace.manage | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| CANCEL | READY_FOR_PUBLISHING | documents.revision.cancel | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| COMPLETE_APPROVAL | PENDING_APPROVAL | documents.revision.approve | ASSIGNED_APPROVER |
| COMPLETE_REVIEW | PENDING_REVIEW | documents.revision.review | ASSIGNED_REVIEWER |
| COMPLETE_TRAINING | PENDING_TRAINING | — | PERMISSION_DOCUMENTS_TRAINING_COMPLETE, PERMISSION_DOCUMENTS_TRAINING_MANAGE, PERMISSION_TRAINING_MATERIAL_MANAGE |
| GENERATE_REVIEW_SNAPSHOT | DRAFT | documents.revision.submit_review | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| OBSOLETE | EFFECTIVE | documents.revision.obsolete | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| OPEN_PUBLISHING_WORKSPACE | READY_FOR_PUBLISHING | documents.revision.open_publishing_workspace | PERMISSION_DOCUMENTS_REVISION_OPEN_PUBLISHING_WORKSPACE |
| PUBLISH | READY_FOR_PUBLISHING | documents.workspace.manage | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| REGENERATE_SNAPSHOT | DRAFT | documents.revision.submit_review | PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| REJECT_APPROVAL | PENDING_APPROVAL | documents.revision.reject_approval | ASSIGNED_APPROVER |
| REJECT_REVIEW | PENDING_REVIEW | documents.revision.reject_review | ASSIGNED_REVIEWER |
| SUBMIT_FOR_REVIEW | DRAFT | documents.revision.submit_review | AUTHOR |
| UPDATE_DRAFT_METADATA | DRAFT | documents.revision.update_draft_metadata | PERMISSION_DOCUMENTS_REVISION_UPDATE_DRAFT_METADATA |
| UPGRADE_REVISION | EFFECTIVE | documents.revision.upgrade | AUTHOR, PERMISSION_DOCUMENTS_WORKSPACE_MANAGE |
| UPLOAD_SOURCE | DRAFT | documents.revision.upload_source | AUTHOR |

### UNCONTROLLED_COPY

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | READY_FOR_DISTRIBUTION | documents.uncontrolled_copy.cancel_request | — |
| DISTRIBUTE | READY_FOR_DISTRIBUTION | documents.uncontrolled_copy.distribute | — |

### REPORT_ARTIFACT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| PLACE_HOLD | NOT_HELD | — | HOLD_RIGHT |
| RELEASE_HOLD | HELD | — | HOLD_RIGHT |

### REPORT_RUN

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| RETRY | FAILED, RETRY_SCHEDULED | — | MAY_RETRY |

### REPORT_SCHEDULE

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CHANGE_OWNER | ANY | — | MAY_MANAGE |
| DELETE | ANY | — | MAY_MANAGE |
| PAUSE | ANY | — | MAY_MANAGE |
| RESUME | ANY | — | MAY_MANAGE |

### REPORT_TEMPLATE

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | reports.definition.approve | ✕ AUTHOR, ✕ SUBMITTER |
| APPROVE_GMP | PENDING_APPROVAL | reports.definition.approve | ✕ AUTHOR, ✕ SUBMITTER |
| DELETE | ANY | reports.definition.manage | — |
| DISCARD_REVISION | ANY | reports.definition.discard_revision | — |
| REJECT | PENDING_APPROVAL | reports.definition.approve | ✕ AUTHOR, ✕ SUBMITTER |
| REJECT_GMP | PENDING_APPROVAL | reports.definition.approve | ✕ AUTHOR, ✕ SUBMITTER |
| SET_ENABLED | ANY | reports.definition.set_enabled | — |
| SUBMIT | ANY | reports.definition.manage | — |
| UPGRADE | ANY | reports.definition.upgrade | — |

### ACCESS_REVIEW_CAMPAIGN

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | IN_PROGRESS | security.access_review.manage | — |
| COMPLETE | IN_PROGRESS | security.access_review.manage | — |
| DECIDE_ITEM | IN_PROGRESS | security.access_review.manage | — |

### TRAINING_ACTIVITY

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| ADD_PARTICIPANTS | PLANNED | training.activity.organize | — |
| ADD_SESSION | PLANNED | training.activity.organize | — |
| CANCEL | IN_PROGRESS, NOTIFIED, PENDING_APPROVAL, PENDING_QA_CONFIRMATION, PLANNED | training.activity.cancel | — |
| CONFIRM_COMPLETION | PENDING_QA_CONFIRMATION | training.activity.close | ✕ LIST_PREPARER |
| CONFIRM_LIST | PLANNED | training.activity.organize | — |
| CONTENT_APPROVE | PENDING_APPROVAL | training.content.approve | CONTENT_APPROVE_ASSIGNEE, ✕ CONTENT_CREATOR |
| CONTENT_APPROVE_FIRST | PENDING_APPROVAL | training.content.approve | CONTENT_APPROVE_FIRST_ASSIGNEE, ✕ CONTENT_CREATOR |
| CONTENT_REJECT | PENDING_APPROVAL | training.content.approve | — |
| DESIGNATE | ANY | training.activity.organize | — |
| FINISH | IN_PROGRESS | — | SENDER |
| HOLD_SESSION | IN_PROGRESS | — | CONDUCTOR |
| NOTIFY | PENDING_APPROVAL, PLANNED | training.activity.organize | — |
| POSTPONE_SESSION | IN_PROGRESS, NOTIFIED, PLANNED | training.activity.organize | — |
| RECORD_ASSESSMENT | IN_PROGRESS | training.assessment.record | — |
| RECORD_ATTENDANCE | IN_PROGRESS | — | CONDUCTOR |
| REOPEN_CONTENT | NOTIFIED, PENDING_APPROVAL | training.activity.organize | — |
| SEND_ATTENDANCE_LIST | IN_PROGRESS | — | SENDER |
| SET_CONTENT_EXEMPTIONS | PLANNED | training.activity.organize | — |
| START_TRAINING | NOTIFIED | — | CONDUCTOR |
| SUBMIT_FOR_APPROVAL | PLANNED | training.activity.organize | — |
| SUPPLEMENTARY | COMPLETED | training.activity.organize | — |
| UPDATE | IN_PROGRESS, NOTIFIED, PENDING_QA_CONFIRMATION, PLANNED | training.activity.organize | — |
| UPDATE_SESSION | PLANNED | training.activity.organize | — |

### TRAINING_ASSESSMENT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | training.assessment.approve | ✕ CREATOR, ✕ SUBMITTER, ✕ UPDATER |
| DELETE | DRAFT | — | CAN_MANAGE |
| RETURN_TO_DRAFT | PENDING_APPROVAL | — | DESIGNER_OR_APPROVER |
| SUBMIT | DRAFT | — | CAN_MANAGE |
| UPDATE | DRAFT | — | CAN_MANAGE |
| UPGRADE_REVISION | EFFECTIVE | — | CAN_MANAGE |

### TRAINING_JOB_ASSIGNMENT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| ACCEPT | PENDING_RECEIVER | training.self.view | RECEIVER |
| APPROVE_EXCEPTION | DRAFT | training.job_assignment.exception.approve | EXCEPTION_ASSIGNEE, ✕ CREATOR, ✕ RECEIVER |
| CANCEL | DRAFT, PENDING_RECEIVER | training.job_assignment.manage | — |
| REQUEST_EXCEPTION | DRAFT | training.job_assignment.manage | — |
| SUBMIT | DRAFT | training.job_assignment.manage | ✕ RECEIVER |
| UPDATE | DRAFT | training.job_assignment.manage | — |

### TRAINING_MATRIX_VERSION

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | training.matrix.approve | APPROVAL_ASSIGNEE, ✕ PREPARER, ✕ REVIEWED_BY, ✕ REVIEW_ASSIGNEE |
| REJECT | PENDING_APPROVAL | training.matrix.approve | APPROVAL_ASSIGNEE, ✕ PREPARER, ✕ REVIEWED_BY, ✕ REVIEW_ASSIGNEE |
| REJECT | PENDING_REVIEW | training.matrix.manage | REVIEW_ASSIGNEE, ✕ PREPARER |
| REVIEW | PENDING_REVIEW | training.matrix.manage | REVIEW_ASSIGNEE, ✕ PREPARER |
| SUBMIT | DRAFT | training.matrix.manage | — |

### TRAINING_PARTICIPANT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CONFIRM_READ | IN_PROGRESS, NOTIFIED | training.self.view | SELF |
| CORRECT_ATTENDANCE | IN_PROGRESS | — | CONDUCTOR, ✕ SELF |
| EXCUSE_READER | IN_PROGRESS, NOTIFIED | — | CONDUCTOR, ✕ SELF |
| REMIND_TO_READ | IN_PROGRESS, NOTIFIED | — | CONDUCTOR |
| REMOVE_PARTICIPANT | PLANNED | training.activity.organize | — |
| SET_PARTICIPATION | IN_PROGRESS, NOTIFIED, PLANNED | — | CONDUCTOR, ✕ SELF |
| SET_PLANNED_ABSENCE | NOTIFIED, PLANNED | training.activity.organize | — |

### TRAINING_PERSONNEL_REVIEW

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| CANCEL | OPEN | training.job_assignment.manage | — |
| CHANGE_CLOSER | OPEN | training.job_assignment.manage | REASSIGN_RIGHT |
| CLOSE | OPEN | training.job_assignment.manage | CLOSER_OK, ✕ SUBJECT |
| CREATE_ACTIVITY | OPEN | training.job_assignment.manage | — |
| UPDATE_ITEM | OPEN | training.job_assignment.manage | — |

### TRAINING_RECORD

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| VOID | ACTIVE | training.record.void | ✕ CONFIRMER |

### TRAINING_RECORD_EXPORT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | training.record.export | APPROVAL_ASSIGNEE, ✕ PREPARER |
| REJECT | PENDING_APPROVAL | training.record.export | APPROVAL_ASSIGNEE, ✕ PREPARER |

### TRAINING_RECORD_EXPORT_BATCH

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | training.record.export | APPROVAL_ASSIGNEE, ✕ PREPARER |
| REJECT | PENDING_APPROVAL | training.record.export | APPROVAL_ASSIGNEE, ✕ PREPARER |

### TRAINING_REQUIREMENT

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING_APPROVAL | training.requirement.approve | APPROVAL_ASSIGNEE, ✕ PREPARER, ✕ REVIEWED_BY, ✕ REVIEW_ASSIGNEE |
| REJECT | PENDING_APPROVAL | training.requirement.approve | APPROVAL_ASSIGNEE, ✕ PREPARER, ✕ REVIEWED_BY, ✕ REVIEW_ASSIGNEE |
| REJECT | PENDING_REVIEW | training.requirement.review | REVIEW_ASSIGNEE, ✕ PREPARER |
| REVIEW | PENDING_REVIEW | training.requirement.review | REVIEW_ASSIGNEE, ✕ PREPARER |
| SUBMIT | DRAFT | training.requirement.prepare | — |

### TRAINING_SUSPENSION

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| RESUME | OPEN | training.job_assignment.manage | ✕ SUBJECT |

### TRAINING_TRAINER_EXCEPTION

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | PENDING | training.trainer.exception.approve | APPROVAL_ASSIGNEE, ✕ REQUESTER, ✕ TRAINER |
| REJECT | PENDING | training.trainer.exception.approve | APPROVAL_ASSIGNEE, ✕ REQUESTER, ✕ TRAINER |

### TRAINING_VENDOR

| Hành động | Ở trạng thái | Quyền cần có | Phải là (✕ = không được là) |
| --- | --- | --- | --- |
| APPROVE | DRAFT | training.admin.manage | ✕ CREATOR |
