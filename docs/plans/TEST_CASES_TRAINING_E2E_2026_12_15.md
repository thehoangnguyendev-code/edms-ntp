# Danh mục test case E2E module Training Management (SOP.0003 v2.0.0)

Ngày lập: 15/12/2026. Người lập: Agent A (BA/QA). Dành cho Agent B chạy trên màn hình thật bằng Playwright + Edge và chụp ảnh từng bước.
Tài liệu này không phải phê duyệt GMP. Chỉ lập từ tài liệu và mã nguồn đã đọc, **chưa bấm thử** trên màn hình; nếu màn hình khác mô tả thì ghi lại là lệch, không tự sửa test.

**Tổng số test case: 273.** Theo ưu tiên: P1 = 129, P2 = 106, P3 = 38.

## 1. Cách dùng

- Môi trường: DEV http://localhost:3000. Môi trường test riêng http://localhost:3112 (cùng route), backend riêng :5100, xem ghi chú "Isolated test stack". **Không chạy trên PROD, không xóa khóa giới hạn đăng nhập Redis, mỗi lần chạy chỉ đăng nhập một lần cho mỗi tài khoản** (MFA qua Mailhog).
- Mật khẩu: do chủ dự án cung cấp trong phiên, truyền qua biến môi trường, không ghi vào file hay ảnh.
- Mọi thao tác GHI (tạo activity, ký, duyệt, chấm) chỉ làm trên môi trường test riêng hoặc trên dữ liệu có tiền tố `E2E-TEST`. Cột "Xác minh phụ" chỉ đọc (GET API, SELECT).
- Tên nút lấy theo màn hình tiếng Anh: Select Approver, Submit for Approval, Reject, Edit Content, Confirm Attendee List, Send Notifications To Training Participants, Prepare Training, Start Training, Postpone, Finish Training, Complete Training, Supplementary Training, Correct Attendance, Cannot Read, Send Reminder, Request Exception, Transfer Preparer, Download test copies, Print attendance sheet. Nếu nút ghi khác, ghi vào báo cáo và dùng nút tương đương.
- Tên ảnh gợi ý có dạng `T-<số TC>-<mô tả>.png`; chụp trước và sau mỗi hành động ghi trạng thái. Mỗi TC có kết luận PASS / FAIL / BLOCKED / KNOWN-GAP-CONFIRMED.
- Loại KNOWN-GAP: chỉ xác nhận hành vi hiện tại đúng như cột "Kết quả mong đợi". Giống mô tả thì kết luận KNOWN-GAP-CONFIRMED, KHÔNG báo là lỗi mới. Khác mô tả (đã sửa hoặc xấu hơn) thì báo.
- Các mã lỗi máy (TRAINING_...) là mã API; màn hình hiện câu tiếng Anh/Việt tương ứng. Không dùng chữ hiển thị làm căn cứ máy.

### Menu và đường dẫn chính (route thật trong frontend)

| Chức năng | Menu | Route |
|---|---|---|
| Danh sách / chi tiết activity | Training Management > Training Programme > Training Activities | /training-management/activities, /activities/:id |
| Tạo / sửa / chuẩn bị / tiến hành | các nút trên activity | /activities/new, /:id/edit, /:id/prepare, /:id/conduct |
| Session Workspace | trong activity | /activities/:id/sessions/:sid/workspace |
| Yêu cầu đào tạo | Training Programme > Training Requirements | /training-management/requirements |
| Ma trận | Training Programme > Training Matrix | /training-management/matrix |
| Thư viện bài kiểm tra | Training Programme > Tests Library | /training-management/tests-library |
| Đánh giá tác động | Training Programme > Document Impact Assessment | /training-management/document-impact-assessment |
| Đào tạo theo tài liệu | Document Trainings | /training-management/document-trainings |
| Giao việc / chữ ký mẫu / rà soát nhân sự | Personnel Qualification | /training-management/job-assignments, /specimen-signatures, /personnel-reviews |
| Compliance, hồ sơ, xuất hồ sơ, sổ cấp mã, bằng chứng cũ | Training Records & Compliance | /training-management/compliance, /records, /record-exports, /number-allocation-log, /legacy-evidence |
| Đào tạo của tôi | My Training | /training-management/my-training, /tasks, /records, /participations/:id |
| Training Properties, Work Positions, Code Rules | System Administration > Training Administration | /system-administration/training-administration |
| SoD, Permission Sets, Access Profiles | Security & Authorization | menu Security & Authorization |

### Quyền chính (permission code)
training.module.view, activity.view / organize / conduct / cancel / close, code.allocate, content.approve, approval.designate / reassign, assessment.manage / manage_all / approve / record / view, paper.transcribe / verify, matrix.view / manage / approve / manage_senior, requirement.view / prepare / review / approve, job_assignment.view / manage / exception.approve, signature.view / manage / confirm, record.view / export / void, trainer.qualified, trainer.exception.approve, quality_manager, attendance.receive, self.view, scope.all, settings.view / manage, admin.properties.view.

## 2. Tài khoản và vai trò (không ghi mật khẩu)

| Tài khoản | Vai trò dùng trong test | Ghi chú |
|---|---|---|
| admin | Quản trị, TRN_QA_MANAGER, tạo/duyệt, ký thay mọi vai trò khi cần; chỉ Administrator gán quyền | giữ cả quyền soạn và duyệt để test (D-2); gán quyền cần chữ ký điện tử |
| approver.test1 | Người duyệt nội dung/ma trận; người duy nhất thấy ma trận cấp cao | giữ cả quyền soạn và duyệt (tài khoản thử); đã đặt lại mật khẩu 14/12, đổi mật khẩu ở lần đăng nhập đầu |
| user.a.test | Người duyệt nội dung thứ hai; Quality Assurance, QA Specialist | giữ cả hai quyền (tài khoản thử) |
| dco.test1 | DCO, chỉ 7 quyền xem; dùng cho test âm tính quyền | không có quyền thao tác |
| author.test1 | Author tài liệu | **không đăng nhập được trên DEV** (password_hash không phải BCrypt), dùng trên môi trường test riêng hoặc ghi BLOCKED |
| reviewer.test1, reviewer.test2 | Reviewer tài liệu, người rà soát thứ hai | quyền xem Training |
| trainee.test1, trainee.test2 | Học viên (module.view, self.view), TEST-TRN-01/02 | dùng cho My Training, ký tự đọc |
| trainer.test1 | Giảng viên (activity.view/conduct, assessment.record, paper.print/transcribe, record.view), TEST-TRN-03 | |
| uat31.head.qa, uat31.head.qc, uat31.head.prod | Trưởng bộ phận QA, QC, Production (cần role Training - QA Manager hoặc Content Approver, đặt department_head_id cho lần chạy và trả lại) | chỉ approver.test1 và user.a.test duyệt nội dung được nếu chưa gán role |
| uat31.s1.pass1 ... | Học viên của kịch bản UAT 31/10 (đạt, trượt, vắng, nghỉ việc, nghỉ dài) | 19 tài khoản; một số để Terminated/Suspended có chủ đích |
| super.admin | Cổng bảo trì | ngoài phạm vi Training |

Quyền trên DEV chưa ai giữ (chủ dự án phải cấp, cần admin ký): training.quality_manager, training.trainer.qualified, training.attendance.receive. Test dùng chúng ghi BLOCKED nếu chưa cấp.

## 3. Dữ liệu nền cần có

- D1: 1 tài liệu SOP Effective phiên bản 1 và 1 phiên bản 2 đang Pending Training (hoặc tạo bằng Upgrade Revision), Doc Type có đào tạo, chủ đề không có số tài liệu để thử C1.
- D2: Work Position có ma trận Effective (QC, QA), 1 ma trận Draft; Position QM đánh dấu Quản lý cấp cao.
- D3: 8 học viên Active trong QC, 2 trong QA, 1 Suspended, 1 Terminated; ít nhất 1 người có tên bộ phận nhưng department_id rỗng (A-9).
- D4: Trưởng bộ phận QA, QC (department_head_id) đang hoạt động; 1 bộ phận không có Trưởng.
- D5: Bài kiểm tra đã Approved (tự luận và checklist A/B/C), 1 bài Draft.
- D6: Training Properties: retraining_limit = 2, QA/HR department đã chọn, nhắc 3 và 1 ngày.
- D7: Mailhog bật để đọc e-mail; ngôn ngữ người nhận trộn EN và VI.
- D8: Cách chạy scheduler (06:30) hoặc kích hoạt job trên môi trường test riêng; không chạy trên DEV nếu chưa được phép.

## 4. Thứ tự chạy và phụ thuộc

| Thứ tự | Nhóm | Phụ thuộc | Ghi chú |
|---|---|---|---|
| 1 | 00 Chuẩn bị | không | smoke, chốt dữ liệu nền |
| 2 | 01 Thiết lập | 00 | tạo Work Position, ma trận, yêu cầu, giảng viên |
| 3 | 02 Tài liệu và Compliance | 01 | tạo activity sinh từ tài liệu |
| 4 | 03 Vòng đời (happy path) | 01, 02 | tạo activity E2E dùng cho các nhóm sau |
| 5 | 04 Tự đọc | 01, 02 | activity riêng |
| 6 | 05 Giấy | 03 | dùng activity có bài thi giấy |
| 7 | 06 Đánh giá, bổ sung | 03 | cần người trượt và vắng từ 03 |
| 8 | 07 Giao việc, chữ ký mẫu, hồ sơ | 03, 06 | cần người đã học đủ |
| 9 | 08 Question bank | 01 | có thể chạy sớm, bài kiểm tra cần cho 03 |
| 10 | 09 Phân quyền, SoD | 01-08 | âm tính trên đối tượng đã có |
| 11 | 10 Biên, đồng thời | 03 | cần hai trình duyệt |
| 12 | 11 Xuất file | 03, 06, 07 | sau khi dữ liệu đã có |
| 13 | 12 Thông báo, scheduler | 03, 04, 06 | cần Mailhog và job |
| 14 | 13 E-sign, Audit, ngôn ngữ | tất cả | đối chiếu cuối |
| 15 | 14 KNOWN-GAP | tất cả | cuối cùng |

Ghi chú: các TC loại KNOWN-GAP nằm lẻ trong nhóm nghiệp vụ (0622, 0711, 0809) vẫn chạy cùng nhóm đó; nhóm 14 gom phần còn lại. TC-TR-0350 gộp vào TC-TR-1420.

## 5. Các test case

Cột: Tiền ĐK = tiền điều kiện. Các bước phân tách bằng số. Ảnh nhiều thì phân tách bằng dấu chấm phẩy.

### Nhóm 00. Chuẩn bị và kiểm tra khói (smoke) (6 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0001 | Đăng nhập từng tài khoản và thấy đúng menu Training | Quy ước | Chức năng | P1 | Môi trường 3112 đã khởi động | 1. Đăng nhập admin<br>2. Mở menu Training Management, ghi lại các mục<br>3. Lặp lại với trainee.test1, trainer.test1, dco.test1, approver.test1 | admin thấy đủ nhóm Training Programme / Records & Compliance / Personnel Qualification / My Training. trainee.test1 chỉ thấy My Training. dco.test1 chỉ thấy các mục xem | T-0001-menu-<user>.png | GET /api/auth/me kiểm quyền (đọc) |
| TC-TR-0002 | Ghi nhận trạng thái quyền nền chưa ai giữ | RA_SOAT 5.1 | Biên | P1 | admin | 1. Mở Security & Authorization > Access Profiles, tìm quyền training.quality_manager, training.trainer.qualified, training.attendance.receive, training.senior_status.view | Ghi lại ai giữ (DEV: 0 người giữ 3 quyền đầu). Nếu cần cho TC sau thì xin chủ dự án cấp (cần chữ ký điện tử của admin), KHÔNG tự đổi hồ sơ | T-0002-perm-holders.png | Đọc bảng role_permissions |
| TC-TR-0003 | Chốt dữ liệu nền trước khi chạy | Quy ước | Chức năng | P1 | admin | 1. Lập bảng: tài liệu SOP Effective có phiên bản 1, tài liệu có phiên bản 2 Pending Training, 1 Work Position có ma trận Effective, 5 người học Active trong bộ phận QC, 1 Trưởng bộ phận QA và QC đặt trên bộ phận | Ghi ID/mã vào sổ chạy. Thiếu mục nào thì ghi BLOCKED cho nhóm phụ thuộc | T-0003-data.png | Không ghi DB |
| TC-TR-0004 | Ngôn ngữ giao diện EN và VI đổi không mất trạng thái | feedback language | Chức năng | P3 | Đang mở một activity | 1. Đổi ngôn ngữ EN sang VI ở Preferences<br>2. Quan sát trang | Trang không tải lại, tab và bộ lọc giữ nguyên, nhãn đổi sang tiếng Việt theo từ điển SOP (Trưởng bộ phận, rà soát) | T-0004-lang-vi.png | - |
| TC-TR-0005 | Định dạng ngày giờ toàn module | feedback time format | Chức năng | P2 | Có activity và audit | 1. Xem danh sách activity, tab Audit Trail, My Training | Mọi ngày giờ dạng dd/MM/yyyy HH:mm:ss UTC+7, không có ISO thô, không UUID | T-0005-datetime.png | - |
| TC-TR-0006 | Tên menu và tiêu đề trang dùng tên chức năng | feedback titles | Chức năng | P3 | admin | 1. Mở từng màn Training, đọc tiêu đề và breadcrumb | Tiêu đề là tên menu, trang chi tiết là "<Chức năng> Details", không hiện mã nội bộ | T-0006-titles.png | - |

### Nhóm 01. Thiết lập nền (Training Settings, Work Position, Ma trận, Yêu cầu, Giảng viên, Mã) (28 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0101 | Xem Training Properties và các tab | HD Q5 | Chức năng | P1 | admin | 1. System Administration > Training Administration > Training Properties<br>2. Mở từng tab (có Assessment, Reminders) | Các tab hiện đủ, có ô "Retrainings before the head is told" ở tab Assessment, giá trị mặc định 2 | T-0101-properties.png | - |
| TC-TR-0102 | Đổi giới hạn đào tạo lại hợp lệ và ghi audit | D-5, Q5 | Chức năng | P1 | admin | 1. Đổi ô Retrainings sang 3<br>2. Lưu, ký điện tử<br>3. Mở Audit Trail | Lưu được, audit ghi cũ 2 mới 3, tên người làm, giờ UTC+7 | T-0102-limit-saved.png<br>T-0102-audit.png | GET training settings |
| TC-TR-0103 | Giới hạn đào tạo lại ngoài khoảng 0 đến 10 | D-5 | Âm tính | P2 | admin | 1. Nhập -1, 11, 2.5, chữ, rỗng, lần lượt lưu | Mỗi trường hợp bị từ chối có thông báo rõ, giá trị cũ giữ nguyên, không audit mới | T-0103-limit-invalid-<giá trị>.png | - |
| TC-TR-0104 | Giới hạn bằng 0 và bằng 10 | D-5 | Biên | P3 | admin | 1. Lưu 0 rồi 10 | Chấp nhận cả hai. Với 0 thì lần không đạt đầu tiên đã vượt (kiểm ở TC-TR-0605) | T-0104-limit-edge.png | - |
| TC-TR-0105 | Người không có quyền sửa Properties | PERM | Phân quyền-SoD | P1 | trainee.test1 | 1. Mở đường dẫn /system-administration/training-administration<br>2. Thử PUT settings bằng API | Màn hình bị ẩn hoặc Access Denied, API trả 403, không đổi dữ liệu | T-0105-denied.png | Gọi API bằng token trainee |
| TC-TR-0106 | Cấu hình số ngày nhắc, hạn gửi kết quả 7 ngày làm việc | REQ-TR-053, N-14 | Chức năng | P2 | admin | 1. Tab Reminders: đổi ngày nhắc tự đọc (mặc định 3 và 1), makeup_reminder_days (14), results_due_day_type<br>2. Lưu | Lưu có audit cũ/mới, giá trị âm hoặc chữ bị từ chối | T-0106-reminders.png | - |
| TC-TR-0107 | Đặt bộ phận QA và HR trong Training Properties | D-9, D-14 | Chức năng | P2 | admin | 1. Chọn QA department và HR department<br>2. Lưu | Lưu được, dùng cho danh sách người thiếu toàn nhà máy (TC-TR-0345) | T-0107-qa-hr.png | - |
| TC-TR-0108 | Tạo Work Position mới (tên có dấu, tên dài) | APD.0011, REQ-TR-021 | Chức năng | P2 | admin | 1. Work Positions > New<br>2. Tên "Kỹ thuật viên Kiểm nghiệm vi sinh" rồi tên 150 ký tự<br>3. Lưu | Lưu được, tên hiện đúng dấu, tên quá dài bị từ chối hoặc cắt có báo, có trang chi tiết và tab Audit | T-0108-wp-created.png | - |
| TC-TR-0109 | Trùng tên Work Position | TRAINING_JOB_ROLE_NAME_USED | Âm tính | P2 | Có Work Position | 1. Tạo Work Position cùng tên (khác hoa thường) | Bị từ chối TRAINING_JOB_ROLE_NAME_USED | T-0109-wp-dup.png | - |
| TC-TR-0110 | Xóa Work Position đang dùng | TRAINING_JOB_ROLE_IN_USE | Âm tính | P2 | Position có trong ma trận | 1. Thử xóa hoặc ngừng | Bị từ chối TRAINING_JOB_ROLE_IN_USE, nêu nơi đang dùng | T-0110-wp-inuse.png | - |
| TC-TR-0111 | Sửa mô tả Work Position báo Trưởng bộ phận một lần | V4, N-02 | Thông báo | P1 | Bộ phận có Trưởng Active, người sửa không phải Trưởng | 1. Sửa mô tả vị trí, lưu<br>2. Đăng nhập Trưởng bộ phận, mở thông báo | Đúng 1 thông báo training.job_description_changed (EN hoặc VI theo ngôn ngữ người nhận), audit cũ/mới | T-0111-notice.png | Đọc notification_outbox |
| TC-TR-0112 | Sửa mô tả: ba trường hợp không gửi | V4 | Biên | P2 | Như 0111 | 1. a) Trưởng bộ phận tự sửa<br>2. b) Bộ phận chưa có Trưởng Active<br>3. c) Tạo vị trí mới | Không có thông báo nào trong cả ba | T-0112-no-notice-<a/b/c>.png | - |
| TC-TR-0113 | Tạo ma trận Draft và thêm dòng | REQ-TR-021, APD.0011 | Chức năng | P1 | User có quyền chuẩn bị ma trận (TRN_DEPT_COORDINATOR hoặc admin) | 1. Training Programme > Training Matrix > New cho bộ phận QC<br>2. Thêm dòng SOP, tích các vị trí, cột "Annual"<br>3. Lưu | Trạng thái Draft, dòng lưu đủ, audit tạo/lưu | T-0113-matrix-draft.png | - |
| TC-TR-0114 | Ma trận trống và dòng trùng | TRAINING_MATRIX_ROWS_REQUIRED, ROW_DUPLICATE | Âm tính | P2 | Ma trận Draft | 1. Gửi duyệt ma trận không dòng nào<br>2. Thêm cùng SOP hai lần | Bị từ chối bằng mã TRAINING_MATRIX_ROWS_REQUIRED và TRAINING_MATRIX_ROW_DUPLICATE | T-0114-matrix-invalid.png | - |
| TC-TR-0115 | Gửi duyệt và duyệt ma trận (một bước duyệt) | Matrix authz 12/11 | Chức năng | P1 | Ma trận Draft có dòng | 1. Người chuẩn bị Submit<br>2. Người duyệt (TRN_QA_MANAGER) Approve có ký điện tử | Draft sang Pending Review sang Effective, bản trước thành Obsoleted, audit từng bước | T-0115-matrix-flow-<bước>.png | - |
| TC-TR-0116 | Chỉ người chuẩn bị mới sửa; Transfer Preparer | Matrix authz | Phân quyền-SoD | P1 | Ma trận Draft của user A | 1. User B (cùng quyền) mở sửa<br>2. Quản trị Transfer Preparer sang B với lý do | B ban đầu không sửa được (TRAINING_NOT_PREPARER), sau transfer sửa được, audit ghi lý do | T-0116-transfer.png | - |
| TC-TR-0117 | Từ chối ma trận quay về Draft có lý do | SOP.0001, matrix | Chức năng | P2 | Ma trận Pending Review | 1. Approver Reject không lý do<br>2. Reject có lý do | Không lý do bị chặn, có lý do thì về Draft, audit TRAINING_MATRIX_REJECTED | T-0117-matrix-reject.png | - |
| TC-TR-0118 | Ma trận quản lý cấp cao theo từng người giữ chức vụ | V991 | Chức năng | P2 | Position QM có tick Quản lý cấp cao | 1. Tạo ma trận người giữ chức vụ<br>2. Người khác không có training.matrix.manage_senior thử sửa | Chỉ quyền senior sửa được, người khác 403 | T-0118-senior.png | - |
| TC-TR-0119 | Nội dung bắt buộc hằng năm có mục thứ tư "Error trends" | V1 | Chức năng | P1 | admin | 1. Training Requirements > Required Contents | Có 4 mục gồm Error trends (từ khóa trend), hộp thoại không liệt kê cứng tên | T-0119-required-contents.png | - |
| TC-TR-0120 | Thiếu một nội dung bắt buộc chỉ cảnh báo | B5, REQ-TR-031 | Âm tính | P2 | Yêu cầu Draft thiếu "trend" | 1. Gửi duyệt yêu cầu | Có cảnh báo, vẫn gửi được, không chặn | T-0120-required-warn.png | - |
| TC-TR-0121 | Tạo Yêu cầu đào tạo hằng năm, hai bước duyệt | REQ-TR-030, V1001 | Chức năng | P1 | Điều phối viên, TP QA, QM (có thể là admin/approver.test1/user.a.test) | 1. Tạo yêu cầu năm mới<br>2. Thêm dòng theo tháng<br>3. Submit, Review, Approve | DRAFT sang PENDING_REVIEW sang PENDING_APPROVAL sang APPROVED, 3 chữ ký, audit mỗi bước, APD.0118 tải được | T-0121-req-<bước>.png | - |
| TC-TR-0122 | Người lập yêu cầu không tự rà soát | §6, D-1a | Phân quyền-SoD | P1 | Người giữ cả prepare và review | 1. Người lập bấm Review yêu cầu của mình | Theo quyết định 13/12 không khóa theo quyền, nhưng theo bản ghi phải bị chặn hoặc ghi cảnh báo, ghi nhận hành vi thực tế | T-0122-req-self.png | Ghi lại mã lỗi thật |
| TC-TR-0123 | Gửi bản sao yêu cầu cho bộ phận; bộ phận không có Trưởng | D-8 14/12 | Thông báo | P2 | Yêu cầu APPROVED | 1. Gửi bản sao tới 2 bộ phận (1 có Trưởng, 1 không)<br>2. Remind bản chưa nhận | Cảnh báo bộ phận không có Trưởng Active, Trưởng đọc được không cần quyền thêm, có cột who/when, Remind gửi 1 lần | T-0123-copy.png | - |
| TC-TR-0124 | Điều kiện giảng viên (SOP 5.1) bốn dạng | Q4, D-4 | Phân quyền-SoD | P1 | 4 giảng viên: a) chưa đào tạo GMP;b) đã GMP chưa học nội dung;c) đã học, không tham gia tài liệu, không là Trưởng;d) đã học + là Trưởng bộ phận | 1. Với từng người đặt làm giảng viên session<br>2. Bấm Send Notifications | a, b, c bị từ chối kèm lý do từng điều kiện, d qua | T-0124-trainer-<a-d>.png | - |
| TC-TR-0125 | Giảng viên có quyền training.trainer.qualified | Q4 | Phân quyền-SoD | P2 | Người đã GMP, đã học, được cấp quyền (cần chủ dự án cấp) | 1. Đặt làm giảng viên | Qua điều kiện | T-0125-trainer-qualified.png | - |
| TC-TR-0126 | Giảng viên ngoại lệ đã duyệt | Q4 | Chức năng | P2 | Giảng viên không đủ điều kiện, Request Exception | 1. Xin ngoại lệ, người có training.trainer.exception.approve duyệt<br>2. Notify | Qua; audit ngoại lệ; đổi giảng viên khi còn ngoại lệ bị chặn | T-0126-trainer-exception.png | - |
| TC-TR-0127 | Quy tắc mã đào tạo TRN/DC/YY-XXX | REQ-TR-015 | Chức năng | P2 | admin | 1. Training Administration > Code Rules<br>2. Xem trước (Preview), thử mã thiếu bộ phận hoặc dài quá | Preview đúng mẫu, lỗi TRAINING_CODE_RULE_INVALID/ TOO_LONG khi sai, audit khi đổi | T-0127-coderule.png | - |
| TC-TR-0128 | Đào tạo ban đầu gồm ba đơn vị đào tạo HR, QA, Bộ phận liên quan (SOP 5.1.1) | D-54..D-58 | Chức năng | P3 | admin | 1. Ma trận đào tạo: thêm ba dòng bắt buộc cho mọi nhân viên, đơn vị HR, QA, Bộ phận liên quan<br>2. Trình và phê duyệt phiên bản<br>3. Tuân thủ Đào tạo, Danh sách khoảng trống, lọc Nhân viên mới | Nhân viên mới hiện đủ ba dòng và được đánh dấu ở cột Nhân viên mới (vào làm trong 90 ngày; quy ước của phần mềm, chờ QA xác nhận) | T-0128-initial.png | - |

### Nhóm 02. Phân công từ tài liệu, Training Compliance, thông báo (10 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0201 | Tài liệu phiên bản 1 tạo activity, giảng viên là Trưởng bộ phận soạn thảo | V2 | Chức năng | P1 | Tài liệu version 01 được duyệt, bộ phận soạn có Trưởng Active | 1. Document Control duyệt tài liệu<br>2. Mở Document Trainings, mở activity sinh ra, xem session | Activity PLANNED, giảng viên đề xuất là Trưởng bộ phận soạn, đổi được bằng tay | T-0201-v1-trainer.png | - |
| TC-TR-0202 | Tài liệu version 01 bộ phận soạn chưa có Trưởng | V2 | Biên | P2 | Như 0201 | 1. Như 0201 với bộ phận không có Trưởng | Không đề xuất ai, giảng viên để trống, không lỗi | T-0202-no-head.png | - |
| TC-TR-0203 | Nâng phiên bản (revision 2) tạo một hoạt động đào tạo, mỗi bộ phận một buổi | REQ-TR-041 | Chức năng | P1 | SOP Effective v1 | 1. Upgrade Revision, duyệt revision 2<br>2. Mở Document Trainings | Một hoạt động đào tạo, mỗi bộ phận một buổi, giảng viên của buổi là Trưởng bộ phận đó, có bản FOR ONLY INFORMATION trong Training Materials | T-0203-rev2-activity.png | - |
| TC-TR-0204 | Đánh giá tác động trước khi đào tạo | REQ-TR-025, N-01 | Chức năng | P1 | Tài liệu cấp 1-3 vừa ban hành | 1. Document Impact Assessment mở dòng<br>2. Chọn kết quả và vị trí<br>3. Chọn "không cần đào tạo" không lý do | Chọn không đào tạo bắt buộc lý do (TRAINING_IMPACT_OUTCOME_INVALID), có lý do thì ghi, thông báo IMPACT_ASSESSMENT_REQUIRED đã gửi | T-0204-impact.png | - |
| TC-TR-0205 | Đánh giá tác động chọn vị trí không có trong ma trận | TRAINING_IMPACT_NOT_IN_MATRIX | Âm tính | P2 | Như 0204 | 1. Chọn vị trí chưa nằm ma trận | Bị từ chối hoặc cảnh báo bằng mã đó | T-0205-impact-notinmatrix.png | - |
| TC-TR-0206 | Training Compliance liệt kê người còn thiếu | REQ-TR-001 | Chức năng | P1 | Ma trận Effective, người chưa học | 1. Records & Compliance > Training Compliance<br>2. Lọc theo bộ phận | Người thiếu hiện đúng, lọc phía máy chủ, phân trang | T-0206-compliance.png | - |
| TC-TR-0207 | Planned/Overdue và thêm người vào activity có sẵn | REQ-TR-034 | Chức năng | P2 | Có activity PLANNED của chủ đề | 1. Mở dòng thiếu, bấm thêm người vào activity | Người được thêm, đào tạo bổ sung KHÔNG hiện như chỗ trống (D-13a) | T-0207-add-person.png | - |
| TC-TR-0208 | Người nghỉ dài hạn không bị nhắc | D-SRM-6 | Biên | P2 | Tài khoản Suspended | 1. Xem Compliance và danh sách mời | Không gửi nhắc, không thêm được vào bổ sung khi chưa Active | T-0208-leave.png | - |
| TC-TR-0209 | Hạn 10 ngày tài liệu mới | REQ-TR-014, N-13 | Thông báo | P2 | Activity PLANNED có due date = ngày duyệt + 10 | 1. Quan sát trước hạn và sau hạn (đổi giờ hoặc chạy scheduler ở môi trường test) | Quá hạn: thông báo training.term_passed tới Document Control một lần (đã biết N-13 thiếu báo đơn vị tổ chức, xem TC-TR-1407) | T-0209-term.png | Đọc outbox |
| TC-TR-0210 | Danh sách nhiều bộ phận, bộ phận thiếu giảng viên | REQ-TR-016 | Biên | P3 | Activity nhiều session | 1. Xóa giảng viên của một session rồi Notify | Chặn có lý do rõ | T-0210-no-trainer.png | - |

### Nhóm 03. Vòng đời Activity (happy path): Draft, Pending Approval, Notified, Prepare, Start, Session, Điểm danh, Đánh giá, Close (49 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0301 | Tạo activity thủ công, cấp mã TRN | REQ-TR-015, SOP 5.1.4 | Chức năng | P1 | Quyền training.activity.organize và training.code.allocate | 1. Training Activities > New<br>2. Chọn loại Initial/Periodic/Unplanned, hình thức Classroom, 1 chủ đề, 1 session, giảng viên đủ điều kiện<br>3. Lưu | Activity có mã TRN/DC/YY-XXX do máy chủ cấp, trạng thái DRAFT hoặc PLANNED theo màn hình, mã hiện trong Number Allocation Log | T-0301-created.png | GET /training/activities/{id} |
| TC-TR-0302 | Hai activity tạo đồng thời không trùng mã | REQ-TR-015 | Đồng thời | P1 | 2 phiên trình duyệt | 1. Hai người bấm Lưu cùng lúc cùng bộ phận | Hai mã khác nhau liên tiếp, không có mã nhảy trùng, sổ cấp mã đủ 2 dòng | T-0302-two-codes.png | Đọc number_allocation_log |
| TC-TR-0303 | Thêm người tham gia và ma trận người theo session | REQ-TR-035 | Chức năng | P1 | Activity có 2 session | 1. Tab Participants: thêm 5 người, đánh dấu người nào học session nào<br>2. Lưu | Danh sách đúng, người học nhiều session hiện ở nhiều pill | T-0303-participants.png | - |
| TC-TR-0304 | Xác nhận danh sách đầy đủ (không thiếu người) | Q6, REQ-TR-054 | Chức năng | P1 | Mọi người ma trận yêu cầu đã có trong danh sách | 1. Confirm Attendee List, ký điện tử | Xác nhận, không hỏi lý do, danh sách bị khóa (TRAINING_LIST_LOCKED khi sửa), audit TRAINING_LIST_CONFIRMED | T-0304-list-confirmed.png | - |
| TC-TR-0305 | Xác nhận danh sách thiếu người: bắt buộc lý do | Q6, D-6 | Âm tính | P1 | Ma trận yêu cầu 3 người chưa học nhưng chưa có trong danh sách | 1. Confirm Attendee List, ký không ghi lý do<br>2. Ký có lý do | Lần 1 TRAINING_LIST_MISSING_REASON_REQUIRED, lần 2 qua, audit ghi tên người thiếu và lý do không bị cắt | T-0305-list-missing-warning.png<br>T-0305-audit.png | Đọc audit_log detail |
| TC-TR-0306 | Danh sách thiếu người với phiên bản mới | F4, A-11 | Chức năng | P1 | SOP v1 Effective 5 người đã học, activity v2 chỉ thêm 1 người | 1. Confirm Attendee List | Hiện 4 người còn thiếu (phiên bản mới), buộc lý do | T-0306-missing-v2.png | - |
| TC-TR-0307 | Danh sách thiếu người: đào tạo định kỳ liệt kê toàn bộ | F4 | Chức năng | P2 | Activity PERIODIC | 1. Confirm | Liệt kê mọi người ma trận nêu (ghi nhận thêm: có thể cả người bộ phận khác, xem TC-TR-1402) | T-0307-missing-periodic.png | - |
| TC-TR-0308 | Đào tạo lại không có danh sách thiếu | F4 | Chức năng | P2 | Activity RETRAINING | 1. Confirm | Không hiện cảnh báo người thiếu | T-0308-no-list-retraining.png | - |
| TC-TR-0309 | Đào tạo bổ sung không hỏi người thiếu | Q6 | Chức năng | P2 | Activity bổ sung | 1. Confirm | Không hiện cảnh báo | T-0309-no-list-supp.png | - |
| TC-TR-0310 | Chọn tài liệu, bài kiểm tra từ thư viện cho session | REQ-TR-037, V847 | Chức năng | P1 | Bài kiểm tra đã Approved trong Tests Library | 1. Tab Training Materials thêm tài liệu<br>2. Tab Assessment chọn bài từ thư viện | Gắn vào đúng session, không chọn được bản Draft (TRAINING_ASSESSMENT_NOT_APPROVED) | T-0310-material.png | - |
| TC-TR-0311 | Session tự đọc cộng bài kiểm tra bị từ chối | SOP 5.1.2 | Âm tính | P1 | Session hình thức Self-reading | 1. Chọn bài kiểm tra cho session | TRAINING_METHOD_ASSESSMENT_MISMATCH | T-0311-mismatch.png | - |
| TC-TR-0312 | Select Approver: hai người khác nhau | DEC-12-04-02, SOP 5.3.5 | Chức năng | P1 | Activity PLANNED, đã có nội dung | 1. Submit for Approval, mở Select Approver<br>2. Chọn Trưởng bộ phận và Trưởng QA (hoặc người có training.quality_manager), thứ tự | Lưu cặp, ghi chú khi khác Trưởng bộ phận/QA, không cần quyền cố định | T-0312-select-approver.png | - |
| TC-TR-0313 | Chọn trùng một người hai lần | TRAINING_APPROVERS_MUST_DIFFER | Âm tính | P1 | Như 0312 | 1. Chọn cùng người cho cả hai bước | Bị từ chối TRAINING_APPROVERS_MUST_DIFFER | T-0313-approvers-same.png | - |
| TC-TR-0314 | Người duyệt không đủ điều kiện | TRAINING_APPROVER_NOT_ELIGIBLE | Âm tính | P1 | Như 0312 | 1. Chọn trainee.test1 làm người duyệt | TRAINING_APPROVER_NOT_ELIGIBLE (người duyệt phải có training.content.approve) | T-0314-approver-ineligible.png | - |
| TC-TR-0315 | Người tạo activity không tự duyệt | SoD per record | Phân quyền-SoD | P1 | admin vừa tạo vừa được chọn duyệt | 1. Chọn chính người tạo/preparer làm approver rồi Approve | Bị chặn theo bản ghi, thông báo rõ | T-0315-self-approve.png | - |
| TC-TR-0316 | Gửi duyệt kiểm giảng viên | F2, A-6 | Âm tính | P1 | Giảng viên không đủ điều kiện, chưa có ngoại lệ | 1. Submit for Approval | Bị từ chối ngay ở bước gửi duyệt, không đợi Notify | T-0316-submit-trainer.png | - |
| TC-TR-0317 | Duyệt lần 1 rồi lần 2 | DEC-11-23-10 | Chức năng | P1 | Đã Select Approver | 1. Đăng nhập approver 1, Approve (ký)<br>2. Đăng nhập approver 2, Approve (ký) | Trạng thái PENDING_APPROVAL, sau bước 2 sang PLANNED/Approved, chữ ký 2 dòng trong tab Signatures, audit đủ | T-0317-approve1.png<br>T-0317-approve2.png | - |
| TC-TR-0318 | Approver 2 không duyệt trước approver 1 | TRAINING_FIRST_APPROVAL_REQUIRED | Âm tính | P1 | PENDING_APPROVAL | 1. Approver 2 thử duyệt trước | TRAINING_FIRST_APPROVAL_REQUIRED | T-0318-first-approval.png | - |
| TC-TR-0319 | Reject nội dung quay về Planned giữ cặp người duyệt | DEC-11-23-10 | Chức năng | P1 | PENDING_APPROVAL | 1. Approver bấm Reject có lý do<br>2. Xem cặp approver | Về PLANNED, giữ cùng cặp, audit TRAINING_CONTENT_REJECTED kèm lý do | T-0319-rejected.png | - |
| TC-TR-0320 | Reject không lý do | reason rule | Âm tính | P2 | Như 0319 | 1. Reject để trống lý do | Bị chặn, yêu cầu nhập lý do | T-0320-reject-noreason.png | - |
| TC-TR-0321 | Edit Content khi Pending Approval và Notified | phase1 | Chức năng | P2 | PENDING_APPROVAL và NOTIFIED | 1. Bấm Edit Content<br>2. Sửa nội dung | Mở lại nội dung, chữ ký duyệt cũ mất hiệu lực, audit TRAINING_CONTENT_REOPENED | T-0321-edit-content.png | - |
| TC-TR-0322 | Gửi thông báo mời nền (bulk) | phase2 | Thông báo | P1 | Activity đã duyệt, 5 người tham gia | 1. Send Notifications To Training Participants<br>2. Theo dõi tiến trình | Chạy nền, hiện tiến trình (detail.invitations), Activity sang NOTIFIED, 5 thông báo INVITED, mail vào Mailhog | T-0322-notify-progress.png<br>T-0322-mailhog.png | notification_email_outbox |
| TC-TR-0323 | Gửi lại thông báo | phase2 | Thông báo | P2 | NOTIFIED, một mail lỗi | 1. Resend notifications | Chỉ gửi người chưa nhận, không gửi trùng; khi không còn ai: TRAINING_NOTIFICATIONS_NOTHING_TO_RESEND | T-0323-resend.png | - |
| TC-TR-0324 | Notified bị khóa: chỉ còn Postpone và Edit Content | phase2 | Chức năng | P1 | NOTIFIED | 1. Thử thêm session, đổi giảng viên, đổi bài kiểm tra, thêm người | Mọi thao tác bị khóa (TRAINING_ACTIVITY_FIELD_LOCKED hoặc nút ẩn); hiện trạng 403 POLICY_NOT_CONFIGURED đã biết | T-0324-locked.png | - |
| TC-TR-0325 | Prepare Training: checklist và tải bản in bài kiểm tra | phase2 | Chức năng | P1 | NOTIFIED, bài thi giấy | 1. Prepare Training<br>2. Tick checklist từng session<br>3. Download test copies | Ghi ai tải, khi nào, bản số; nút Fill in from the record điền được | T-0325-prepare.png | - |
| TC-TR-0326 | Start Training yêu cầu đã Prepare | phase2 | Âm tính | P1 | Session chưa Prepare | 1. Bấm Start Training | Bị chặn, nêu session chưa chuẩn bị | T-0326-start-blocked.png | - |
| TC-TR-0327 | Start Training thành công có ký điện tử | phase2 | Chức năng | P1 | Đã Prepare, đã phát exam pack nếu bài giấy | 1. Start Training, ký | Trạng thái IN_PROGRESS, chữ ký TRAINING_SESSION_STARTED, audit | T-0327-started.png | - |
| TC-TR-0328 | Điểm danh bằng Session Workspace | REQ-TR-045/046 | Chức năng | P1 | IN_PROGRESS | 1. Mở Session Workspace<br>2. Chọn Present, Online, Absent cho từng người, lưu | Mọi người có trạng thái, Absent ghi "Vắng mặt" (list gốc không đổi), audit TRAINING_ATTENDANCE_RECORDED | T-0328-attendance.png | - |
| TC-TR-0329 | Không đóng buổi khi còn người chưa có trạng thái | REQ-TR-046 | Âm tính | P1 | 1 người chưa điểm danh | 1. Finish Training | Bị chặn TRAINING_ATTENDANCE_NOT_RECORDED | T-0329-not-recorded.png | - |
| TC-TR-0330 | Correct Attendance sau khi gửi | REQ-TR-017/OP-17 | Chức năng | P2 | Attendance đã gửi | 1. Correct Attendance với lý do<br>2. Thử không lý do | Có lý do: đổi và audit cũ/mới; không lý do bị chặn; người đã có kết quả bị chặn TRAINING_ATTENDANCE_HAS_RESULT | T-0330-correct.png | - |
| TC-TR-0331 | Check-in bằng mã tại buổi | TRAINING_CHECKIN | Chức năng | P3 | Session hôm nay | 1. Mở check-in, trainee nhập mã<br>2. Nhập sai mã, ngày không phải hôm nay | Đúng mã thì Present; lỗi TRAINING_CHECKIN_CODE_INVALID / NOT_TODAY / ALREADY | T-0331-checkin.png | - |
| TC-TR-0332 | Nhiều session: mỗi session có giảng viên, tài liệu, bài thi riêng | V847 | Chức năng | P1 | Activity 3 session | 1. Điền 3 session khác nhau<br>2. Notify và Start | Mỗi session hiện đúng nội dung riêng, exam pack từng session | T-0332-3sessions.png | - |
| TC-TR-0333 | Hủy session (Cancel session) | V848 | Chức năng | P2 | Activity có 2 session | 1. Cancel session 2 có lý do | Session CANCELLED, không tính vào tháng chuyển, người của session chỉ học session còn lại, audit lý do | T-0333-cancel-session.png | - |
| TC-TR-0334 | Hủy session đã có điểm danh | ĐX 2.3 | Âm tính | P2 | Session có Attendance | 1. Cancel session | Bị chặn vì đã có bằng chứng | T-0334-cancel-blocked.png | - |
| TC-TR-0335 | Hoãn (Postpone) giữ mã, lý do vào Ghi chú | REQ-TR-020, SOP 5.3.3 | Chức năng | P1 | NOTIFIED | 1. Postpone session sang ngày khác với lý do<br>2. Thử không lý do | Mã giữ nguyên, lý do vào sổ cấp mã Ghi chú, thông báo hoãn gửi người học, lịch cũ trong lịch sử; không lý do bị chặn | T-0335-postpone.png | - |
| TC-TR-0336 | Hoãn nhiều lần | REQ-TR-020 | Biên | P3 | Đã hoãn 1 lần | 1. Hoãn lần 2, lần 3 | Ghi đủ từng lý do, thông báo lại mỗi lần | T-0336-postpone-many.png | - |
| TC-TR-0337 | Hủy cả activity | activity.cancel | Chức năng | P2 | PLANNED chưa có điểm danh | 1. Cancel activity có lý do | CANCELLED, mã vẫn trong sổ, không xóa dữ liệu | T-0337-cancel-activity.png | - |
| TC-TR-0338 | Hủy activity đã có kết quả | TRAINING_ACTIVITY_HAS_RESULTS | Âm tính | P1 | Activity đã chấm | 1. Cancel | TRAINING_ACTIVITY_HAS_RESULTS | T-0338-cancel-results.png | - |
| TC-TR-0339 | Complete Training và Finish Training | SOP 5.3.6, 5.3.7 | Chức năng | P1 | Mọi người có kết quả | 1. Finish Training, ký, Complete Training | Trạng thái COMPLETED, hồ sơ ghi cho người Đạt, tài liệu sang Ready For Publishing (activity của document), audit | T-0339-finish.png<br>T-0339-complete.png | - |
| TC-TR-0340 | Finish khi còn kết quả trống | TRAINING_ACTIVITY_NOT_COMPLETED | Âm tính | P1 | 1 người chưa chấm | 1. Finish Training | Bị chặn có lý do | T-0340-finish-blocked.png | - |
| TC-TR-0341 | Đóng activity (Close) bởi DCO-QA | REQ-TR-054 | Chức năng | P1 | Đã Complete | 1. DCO-QA xác nhận hoàn thành | Chữ ký thứ ba, audit TRAINING_ACTIVITY_CLOSED | T-0341-closed.png | - |
| TC-TR-0342 | Tài liệu hiệu lực khi còn người vắng/trượt/nghỉ việc | S1 UAT, 31/10 | Chức năng | P2 | Revision 2 hoàn tất đào tạo nhưng còn người vắng | 1. Publish revision 2 | Revision Effective dù có người vắng (quyết định 31/10), người vắng có hàng đợi bổ sung | T-0342-effective.png | - |
| TC-TR-0343 | Chuyển tháng chủ đề: đã tổ chức đủ trong tháng thì không chuyển | Q3, D-3 | Chức năng | P1 | Dòng yêu cầu tháng M, mọi buổi đã tổ chức | 1. Chạy scheduler 06:30 đầu tháng sau (hoặc kích hoạt job ở môi trường test) | Dòng giữ nguyên tháng M | T-0343-no-move.png | Đọc dòng yêu cầu |
| TC-TR-0344 | Chuyển tháng chủ đề: chưa tổ chức thì dời một lần | Q3, REQ-TR-044 | Chức năng | P1 | Dòng chưa có buổi | 1. Chạy scheduler | Dời sang M+1, giữ tháng gốc, audit, mail tới người lập/organizer/Trưởng | T-0344-moved.png | - |
| TC-TR-0345 | Danh sách người thiếu toàn nhà máy khi QA tổ chức hoặc unit HR/QA | Q9, D-14, D-14a | Chức năng | P1 | Activity QA tổ chức, một activity QC tổ chức | 1. Confirm Attendee List ở cả hai<br>2. Activity có session unit HR kèm session RELATED | QA: người mọi bộ phận; QC: chỉ người QC; session HR: toàn nhà máy, session khác của activity: chỉ người bộ phận | T-0345-scope-qa.png<br>T-0345-scope-qc.png | - |
| TC-TR-0346 | Đào tạo bên ngoài (External) chạy riêng | REQ-TR-010 | Chức năng | P2 | Activity EXTERNAL, giảng viên là tên ngoài | 1. Tạo, Notify từ PLANNED<br>2. Không có đường Submit | Giảng viên ngoài không bị kiểm; thiếu loại EXTERNAL_TYPE bị TRAINING_EXTERNAL_TYPE_REQUIRED | T-0346-external.png | - |
| TC-TR-0347 | Đào tạo online (Kết hợp trực tuyến) ghi Online | REQ-TR-045 | Chức năng | P2 | Hình thức Blended | 1. Ghi một người Online | Trạng thái ONLINE, APD.0117 in "Trực tuyến" | T-0347-online.png | - |
| TC-TR-0348 | Giảng viên có tên trong danh sách học viên | §6 | Phân quyền-SoD | P2 | Trainer cũng là trainee | 1. Tự chấm bài của chính mình | Bị chặn TRAINING_ASSESSMENT_SELF | T-0348-self-grade.png | - |
| TC-TR-0349 | Người ngoài có tên (khách) không phải đọc | C4 | Biên | P3 | Tự đọc có người NAME_ONLY | 1. Xem tháng chuyển | Không chặn việc giữ tháng | T-0349-nameonly.png | - |

### Nhóm 04. Tự đọc (Self-reading, APD.0108, điện tử) (14 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0401 | Tạo activity tự đọc 2 bộ phận và mời | D-SRM, REQ-TR-036 | Chức năng | P1 | SOP Effective, 2 bộ phận | 1. Tạo activity Self-reading<br>2. Thêm người 2 bộ phận<br>3. Duyệt, Notify | Chỉ phát hành My Training, không điểm danh, không APD.0117, mỗi bộ phận một APD.0108 | T-0401-selfread-created.png | - |
| TC-TR-0402 | Người học xác nhận đọc bằng ký điện tử trên màn nhân viên | S5 UAT | Chức năng | P1 | trainee.test1 chỉ có training.self.view | 1. My Training > mở Participation (/participations/{id})<br>2. Mở tài liệu, ký | Ký được trên màn riêng, trạng thái READ_CONFIRMED, audit; không 403 | T-0402-confirm-read.png | - |
| TC-TR-0403 | Ký bằng mật khẩu sai và token dùng lại | SOP.0013 | Âm tính | P1 | Như 0402 | 1. Ký với mật khẩu sai 2 lần<br>2. Dùng lại token đã dùng | Mật khẩu sai bị từ chối không đổi trạng thái; token một lần bị từ chối | T-0403-esign-wrong.png | Gọi API verify-signature |
| TC-TR-0404 | Không tự xác nhận hộ người khác | REQ-TR-052 | Phân quyền-SoD | P1 | trainee.test1 và trainee.test2 | 1. Gọi API confirm-read cho người khác | 403/bị chặn | T-0404-confirm-other.png | - |
| TC-TR-0405 | Trưởng bộ phận ký APD.0108 khi mọi người đã ký | D-SRM | Chức năng | P1 | Mọi người của bộ phận đã READ_CONFIRMED | 1. Trưởng bộ phận ký xác nhận; ô "Nhận xét của Trưởng đơn vị" (không bắt buộc) 2. Làm lại để trống | Ký được; nhận xét vào mục Remarks của APD.0108 (lý do của cửa sổ chữ ký KHÔNG in); để trống thì in N/A; nhận xét dài quá 1000 ký tự bị từ chối; audit ghi Head Remarks (17/12/2026) | T-0405-head-confirm.png | - |
| TC-TR-0406 | Trưởng bộ phận ký khi còn người chưa đọc | D-SRM | Âm tính | P1 | Còn 1 người INVITED | 1. Trưởng ký | Bị chặn | T-0406-head-early.png | - |
| TC-TR-0407 | Finish Training chỉ khi mọi bộ phận đã xác nhận | D-SRM | Âm tính | P1 | 1 bộ phận chưa xác nhận | 1. Finish Training | Bị chặn | T-0407-finish-early.png | - |
| TC-TR-0408 | Cannot Read: ghi lý do và ký thành Absent | D-SRM-5 | Chức năng | P1 | Người không thể đọc | 1. Trainer chọn Cannot Read, lý do, ký | Trạng thái ABSENT, vào hàng đợi bổ sung, APD.0108 ghi "Vắng mặt" | T-0408-cannot-read.png | - |
| TC-TR-0409 | Nhắc người chưa đọc N ngày trước hạn và nút Send Reminder | D-SRM-3 | Thông báo | P2 | Reminders 3 và 1 ngày | 1. Chờ scheduler hoặc bấm Send Reminder | Gửi đúng ngày, nút gửi tay có kiểm soát lặp | T-0409-reminder.png | - |
| TC-TR-0410 | Tháng chuyển: tự đọc chỉ được coi là đã tổ chức khi mọi trainee xác nhận | Q10, D-10, D-15 | Chức năng | P1 | Hai buổi tự đọc, một buổi mọi người đã ký, một buổi còn người | 1. Chạy scheduler đầu tháng sau | Buổi đủ xác nhận giữ tháng, buổi còn người bị dời | T-0410-selfread-month.png | - |
| TC-TR-0411 | Tháng chuyển: người Vắng mặt và người báo vắng trước không chặn | C4, D-15 | Biên | P2 | Tự đọc có 1 người ABSENT và 1 người planned_absence | 1. Như 0410 | Hai người này không giữ tháng | T-0411-absent-nomove.png | - |
| TC-TR-0412 | Xác nhận đọc sau cuối tháng vẫn chặn giữ tháng | C4 | Biên | P2 | READ_CONFIRMED vào ngày 1 tháng sau | 1. Như 0410 | Dòng vẫn bị dời | T-0412-late-read.png | - |
| TC-TR-0413 | Người nghỉ việc/nghỉ dài hạn trong tự đọc | D-SRM-6 | Biên | P2 | Tài khoản Terminated và Suspended | 1. Mở APD.0108 và danh sách | Hai người ghi Absent, không nhắc, không thêm vào bổ sung đến khi Active | T-0413-left.png | - |
| TC-TR-0414 | Nhắc bổ sung hằng tuần sau N=14 ngày | D-SRM-6 | Thông báo | P3 | Có người Absent quá hạn | 1. Chạy scheduler | Nhắc organizer và Trưởng đơn vị hằng tuần, không nhắc người Absent | T-0414-makeup-reminder.png | - |

### Nhóm 05. Paper-first (in APD, transcribe, verify) (9 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0501 | Tải bản in bài kiểm tra giấy | Q11, D-11 | Chức năng | P1 | Session phương thức Paper, activity Notified/In progress | 1. Prepare Training > Download test copies | Mỗi người một bản Word, ghi người tải | T-0501-paper-copies.png | Tệp .docx |
| TC-TR-0502 | Nút Download test copies chỉ hiện khi đủ điều kiện | Q11 | Âm tính | P2 | Session online, hoặc chưa có file bài thi | 1. Mở màn Prepare | Nút ẩn hoặc vô hiệu, lý do hiện | T-0502-no-copies.png | - |
| TC-TR-0503 | Bản in có QR và liên kết | TrainingPaperQr | Chức năng | P3 | Bản in tải xong | 1. Mở file | Có mã QR, mã đào tạo, người học (kiểm B-8 ở TC-TR-1404) | T-0503-qr.png | - |
| TC-TR-0504 | Transcribe kết quả giấy | training.paper.transcribe | Chức năng | P1 | Người có quyền transcribe, đã thi giấy | 1. Nhập điểm theo bài giấy, chọn phần checklist A/B/C | Kết quả ở trạng thái chờ xác minh | T-0504-transcribe.png | - |
| TC-TR-0505 | Verify bởi người thứ hai | training.paper.verify | Phân quyền-SoD | P1 | Đã transcribe | 1. Người khác Verify<br>2. Người transcribe tự Verify | Người thứ hai verify được, người đã nhập bị chặn (cặp BLOCK paper) | T-0505-verify.png | - |
| TC-TR-0506 | Quét bài giấy và đính kèm đúng phạm vi session | Run24 | Chức năng | P2 | Có scan PDF | 1. Đính kèm scan vào session | Scan gắn session đúng, người khác không thấy | T-0506-scan.png | - |
| TC-TR-0507 | Bài giấy tải lên thiếu trang hoặc sai định dạng | REQ-TR-049 | Âm tính | P2 | File không phải PDF/Word | 1. Tải lên | TRAINING_EXAM_NOT_PDF / NOT_WORD, TRAINING_FILE_REJECTED | T-0507-bad-file.png | - |
| TC-TR-0508 | Điểm danh giấy và APD.0117 chữ ký tay | APD.0117 | Chức năng | P2 | Danh sách đã in | 1. In Training Attendance List<br>2. Ghi tay rồi nhập | Mẫu có ô ký, cột Ngày thực hiện trống khi chưa tổ chức (Q12) | T-0508-attendance-sheet.png | - |
| TC-TR-0509 | Đào tạo trong phòng họp không thiết bị | feedback paper-first | Chức năng | P2 | Chỉ có bản giấy | 1. Toàn bộ luồng bằng giấy, nhập sau | Ghi được mà không cần thiết bị cá nhân, audit ghi người nhập hộ | T-0509-paper-only.png | - |

### Nhóm 06. Đánh giá, không đạt, đào tạo lại, bù, bổ sung (22 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0601 | Chấm bài đạt tại ngưỡng 70% | REQ-TR-050 | Biên | P1 | Bài điểm 10 | 1. Chấm 6.99 rồi 7.00 | 6.99 Không đạt, 7.00 Đạt | T-0601-70percent.png | - |
| TC-TR-0602 | Bài nhiều phần A/B/C và điểm đạt | V984 | Chức năng | P1 | Checklist có 3 phần | 1. Chọn phần khi nhập điểm<br>2. Thử thiếu phần | Thiếu phần: TRAINING_ASSESSMENT_PART_REQUIRED hoặc INCOMPLETE; đủ thì tính điểm đạt theo pass mark | T-0602-parts.png | - |
| TC-TR-0603 | Không đạt: cờ tạm ngừng việc và thông báo | REQ-TR-051, D-12 | Chức năng | P1 | Học viên trượt | 1. Ghi Failed | Cờ tạm ngừng (Compliance > Work Suspensions), thông báo Trưởng và người học, không chặn chức năng | T-0603-suspension.png | - |
| TC-TR-0604 | Gỡ cờ khi đạt lần đào tạo lại | UAT S4 | Chức năng | P1 | Người trượt hai lần rồi đạt | 1. Ghi Passed ở lần cuối | Mọi cờ mở của chủ đề được gỡ | T-0604-flag-cleared.png | - |
| TC-TR-0605 | Vượt giới hạn đào tạo lại gửi thông báo | Q5, D-5 | Thông báo | P1 | retraining_limit = 2 | 1. Ghi Failed lần 1, 2, 3 cho cùng chủ đề (đã đặt giá trị 0 thì lần 1) | Lần vượt tạo training.retraining_limit_passed cho Trưởng bộ phận của người và Trưởng QA, không chặn | T-0605-limit-passed.png | Đọc outbox |
| TC-TR-0606 | Đếm lần đào tạo lại theo từng chủ đề | F3, D-16 | Biên | P1 | Một người trượt chủ đề A và B một lần mỗi chủ đề | 1. Ghi kết quả | Không vượt giới hạn | T-0606-count-per-topic.png | - |
| TC-TR-0607 | Đếm gộp gốc và bổ sung nhiều chủ đề | C2, D-16 | Biên | P1 | Buổi gốc 2 chủ đề, đợt bổ sung "A; B" | 1. Trượt ở gốc rồi ở bổ sung | Cộng đúng | T-0607-count-supp.png | - |
| TC-TR-0608 | Buổi không có chủ đề không gây lỗi null | CR | Biên | P2 | Session không chủ đề | 1. Ghi Failed | Không lỗi máy chủ | T-0608-no-topic.png | - |
| TC-TR-0609 | Trưởng bộ phận tìm theo tên bộ phận trên tài khoản | A-9 | Biên | P2 | Tài khoản có tên bộ phận nhưng department_id rỗng | 1. Trượt vượt giới hạn | Trưởng vẫn được báo (hoặc ghi nhận lệch nếu chưa sửa) | T-0609-head-lookup.png | - |
| TC-TR-0610 | Lần chấm thứ hai ghi giá trị cũ vào Audit | F8, B-14 | Audit | P1 | Một người đã có kết quả | 1. Chấm lại | Audit có điểm cũ và kết quả cũ | T-0610-audit-old.png | - |
| TC-TR-0611 | Tạo Supplementary Training từ activity đã Complete | REQ-TR-017 | Chức năng | P1 | Có người vắng và người trượt | 1. Supplementary Training, chọn cả hai | Mã gốc + hậu tố a, chỉ gồm người chọn, danh sách riêng | T-0611-supp-create.png | - |
| TC-TR-0612 | Bổ sung lần hai, ba, tới hậu tố b, c | REQ-TR-017 | Biên | P2 | Vắng tiếp | 1. Tạo bổ sung thứ hai và ba | Hậu tố b, c, mã gốc không đổi | T-0612-suffix.png | - |
| TC-TR-0613 | Bổ sung không có người vắng hoặc trượt | ĐX | Âm tính | P2 | Mọi người đạt | 1. Supplementary Training | Bị chặn hoặc nút không có | T-0613-supp-none.png | - |
| TC-TR-0614 | APD.0009 ô "Đào tạo lại" chỉ cho người trượt | Q11, D-11 | Chức năng | P1 | Bổ sung có 1 trượt (A) và 1 vắng | 1. Tải bản giấy của từng người | Người trượt tích "Đào tạo lại", người vắng tích ô của hoạt động gốc, activity gốc EXTERNAL thì để trống | T-0614-apd9-boxes.png | File Word |
| TC-TR-0615 | APD.0117 ghi Đào tạo bù, Đào tạo lại, hỗn hợp | Q11, F6 | Chức năng | P1 | Ba activity bổ sung: chỉ vắng, chỉ trượt, cả hai | 1. Xuất APD.0117 ba lần | "Đào tạo bù / Make-up", "Đào tạo lại / Retraining", "Đào tạo lại và đào tạo bù"; không còn "Đột xuất" | T-0615-apd117-type.png | - |
| TC-TR-0616 | Người trượt chủ đề A nhưng vắng chủ đề B | Q11 | Biên | P2 | Bổ sung nhiều chủ đề | 1. In bản giấy | Buổi A tích Đào tạo lại, buổi B tích ô gốc | T-0616-mixed-topics.png | - |
| TC-TR-0617 | Bổ sung đạt được tính cho yêu cầu chỉ có tên chủ đề | C1, D-13 | Chức năng | P1 | Người học bù đạt | 1. Mở Training Compliance | Chủ đề không còn bị tính thiếu | T-0617-supp-counts.png | - |
| TC-TR-0618 | Bổ sung nhiều chủ đề tính cho từng yêu cầu | D-13a | Chức năng | P2 | Gốc 2 chủ đề | 1. Bù đạt, xem Compliance | Cả A và B không còn thiếu | T-0618-supp-multi.png | - |
| TC-TR-0619 | Bổ sung không hiện là chỗ trống cho người khác | D-13a | Chức năng | P2 | Có activity bổ sung đang lên kế hoạch | 1. Mở Compliance, tìm planned training cho chủ đề | Không gợi ý activity bổ sung | T-0619-supp-hidden.png | - |
| TC-TR-0620 | Retraining sau thất bại: người trượt chỉ được ghi một lần mỗi kết quả | ĐX 2.5 | Biên | P2 | Hai lần thi cùng một buổi | 1. Chấm lần 1 Failed, thi lại lần 2 | Mỗi lần là bản ghi riêng, không ghi đè | T-0620-two-results.png | - |
| TC-TR-0621 | Người vắng nghỉ việc không vào bổ sung | D-SRM-6 | Biên | P2 | Tài khoản Terminated | 1. Thêm vào bổ sung | Bị chặn | T-0621-terminated.png | - |
| TC-TR-0622 | Vắng trên 6 tháng quay lại | REQ-TR-008, N-22 | KNOWN-GAP | P2 | Tài khoản Suspended rồi mở lại | 1. Reinstate tài khoản<br>2. Xem Personnel Reviews | Mở rà soát tự động (chỉ khi từng bị tạm ngưng); người vắng dài không khóa phải mở tay, xem TC-TR-1411 | T-0622-return.png | - |

### Nhóm 07. Giao việc (APD.0024), chữ ký mẫu, hồ sơ cá nhân, chuyển vị trí (16 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0701 | Lập bản giao việc khi đủ ma trận | REQ-TR-055 | Chức năng | P1 | Người đã học đủ ma trận | 1. Job Assignments > New<br>2. Chọn Work Position, quyền hạn, trách nhiệm | Draft tạo được, kiểm tra đủ ma trận thành công | T-0701-assign-new.png | - |
| TC-TR-0702 | Thiếu ma trận: liệt kê mục thiếu | REQ-TR-002 | Âm tính | P1 | Người còn thiếu | 1. Tạo hoặc gửi | TRAINING_MATRIX_INCOMPLETE, liệt kê mục thiếu | T-0702-incomplete.png | - |
| TC-TR-0703 | Thiếu mô tả, quyền hạn hoặc trách nhiệm | REQ-TR-057 | Âm tính | P2 | Draft | 1. Gửi ký khi thiếu một mục | TRAINING_JOB_DUTIES_REQUIRED | T-0703-duties.png | - |
| TC-TR-0704 | Ngoại lệ: yêu cầu, duyệt, giao việc | D-7, 31/10 | Chức năng | P1 | Người thiếu đào tạo | 1. Request Exception<br>2. Người khác duyệt (training.job_assignment.exception.approve) | Ngoại lệ APPROVED, bản giao việc tiếp tục được | T-0704-exception.png | - |
| TC-TR-0705 | Người yêu cầu ngoại lệ không tự duyệt | §6 | Phân quyền-SoD | P1 | admin yêu cầu | 1. Chính người đó duyệt | Bị chặn | T-0705-exception-self.png | - |
| TC-TR-0706 | Người giao việc ký rồi người nhận ký | REQ-TR-058 | Chức năng | P1 | Bản đủ điều kiện | 1. Trưởng ký, nhân viên ký | Trạng thái ACTIVE, thứ tự bắt buộc, người nhận không ký trước | T-0706-sign.png | - |
| TC-TR-0707 | Nhân viên từ chối nhận việc | ĐX 2.6 | Chức năng | P3 | Pending receiver | 1. Người nhận bấm Trả lại (Return) kèm lý do | Về Draft, người giao được báo, lý do vào audit (return_reason, returned_at, V1022); người nhận cần training.self.view (16/12/2026) | T-0707-refuse.png | - |
| TC-TR-0708 | Đổi hoặc bổ sung vị trí tạo bản mới, Lần ban hành tăng | REQ-TR-056 | Chức năng | P1 | Đã có bản ACTIVE | 1. Tạo bản mới với chế độ Thêm vị trí | Bản cũ giữ lại, Lần ban hành +1, bản trước Obsoleted khi bản mới Accept | T-0708-reissue.png | - |
| TC-TR-0709 | Hai bản mở cho cùng một người | TRAINING_JOB_OPEN_EXISTS | Âm tính | P2 | Có bản đang mở | 1. Tạo bản thứ hai | TRAINING_JOB_OPEN_EXISTS | T-0709-open-exists.png | - |
| TC-TR-0710 | Gửi chữ ký mẫu (Specimen Signature) | REQ-TR-059 | Chức năng | P2 | Nhân viên mới | 1. Nhân viên nộp mẫu<br>2. Trưởng bộ phận xác nhận | Trạng thái chuyển Submitted sang Active, mẫu cũ giữ, không áp dụng trước khi xác nhận | T-0710-specimen.png | - |
| TC-TR-0711 | Trưởng bộ phận tự xác nhận chữ ký của mình | OP-08 | KNOWN-GAP | P3 | Trưởng nộp mẫu | 1. Tự xác nhận | Ghi nhận hành vi hiện tại (SOP chưa nêu) | T-0711-specimen-self.png | - |
| TC-TR-0712 | Hồ sơ cá nhân (Training Records) và In APD.0014 | REQ-TR-062 | Chức năng | P1 | Người có nhiều bản ghi | 1. Training Records<br>2. Xuất APD.0014 | Mọi bản ghi Đạt có, không có bản ghi trượt, chỉ thêm không sửa | T-0712-records.png | - |
| TC-TR-0713 | Xuất APD.0014 ký bởi người chuẩn bị và Trưởng QA | REQ-TR-062 | Phân quyền-SoD | P2 | Hai người có record.export | 1. Người chuẩn bị tự ký ô Trưởng QA | Bị chặn khi cùng người; người thứ hai ký được (không buộc là TP QA, xem B-7 TC-TR-1403) | T-0713-apd14-sign.png | - |
| TC-TR-0714 | Hồ sơ không xóa được | REQ-TR-064 | Âm tính | P1 | Có record | 1. Thử void/xóa bản ghi | Chỉ void có lý do bằng training.record.void, bản ghi giữ lại | T-0714-void.png | - |
| TC-TR-0715 | Chuyển bộ phận mở rà soát nhân sự | REQ-TR-065, N-21 | Chức năng | P2 | Đổi bộ phận người dùng | 1. Personnel Reviews mở rà soát<br>2. Điền kết quả, đóng | Danh sách thiếu = ma trận mới trừ đã đạt, thông báo cho Trưởng cũ/mới | T-0715-transfer.png | - |
| TC-TR-0716 | Chuyển cơ sở bàn giao hồ sơ | REQ-TR-066 | Chức năng | P3 | Hai cơ sở | 1. Mở rà soát, bàn giao hồ sơ | Bước bàn giao có ghi và đào tạo như nhân viên mới | T-0716-site.png | - |

### Nhóm 08. Question bank, Exam pack, đề thi (12 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0801 | Tạo bài kiểm tra trong thư viện | REQ-TR-038 | Chức năng | P1 | User training.assessment.manage | 1. Tests Library > New<br>2. Nhập câu hỏi, trọng số<br>3. Lưu Draft | Draft có phiên bản 1, tên bắt buộc (TRAINING_ASSESSMENT_TITLE_REQUIRED), câu hỏi bắt buộc | T-0801-test-new.png | - |
| TC-TR-0802 | Gửi duyệt và duyệt bài kiểm tra bởi người khác | SOP 5.3.5 | Chức năng | P1 | Người soạn A, người duyệt B (có assessment.approve) | 1. A Submit, B Approve (ký) | Bài sang Approved, chọn được cho session | T-0802-test-approve.png | - |
| TC-TR-0803 | Người soạn không tự duyệt | D-1 | Phân quyền-SoD | P1 | User chỉ có approve và manage_all | 1. Tự duyệt đề của chính mình | TRAINING_ASSESSMENT_SELF hoặc bị chặn theo bản ghi (xem A-1) | T-0803-self-approve.png | - |
| TC-TR-0804 | Gán cùng lúc Manage và Approve bị BLOCK | Q1 | Phân quyền-SoD | P1 | admin | 1. Security > Permission Sets tạo bộ có cả training.assessment.manage và approve | Từ chối có chữ "Segregation of Duties" | T-0804-sod-block.png | - |
| TC-TR-0805 | Hồ sơ truy cập: thêm bộ quyền tạo cặp BLOCK | F1 | Phân quyền-SoD | P1 | Hồ sơ đang có người giữ một bộ có manage | 1. Thêm bộ quyền có approve vào hồ sơ | Bị từ chối nêu cặp xung đột | T-0805-profile-sod.png | - |
| TC-TR-0806 | Bật lại hồ sơ bằng sửa cơ bản và thêm hai vế một lần | F1 round 2 | Phân quyền-SoD | P1 | Hồ sơ Inactive có người giữ | 1. a) Bật Active qua sửa cơ bản<br>2. b) Một lần lưu thêm 2 bộ mỗi bộ một vế | Cả hai bị từ chối (đã đóng) | T-0806-profile-bypass.png | - |
| TC-TR-0807 | SoD rule có thể tắt bởi quản trị có chữ ký | Q1 | Phân quyền-SoD | P3 | admin | 1. Segregation of Duties tắt rule training.assessment.manage x approve có ký<br>2. Bật lại | Có ký, có audit, lúc tắt thì gán được | T-0807-sod-toggle.png | - |
| TC-TR-0808 | Ghi kết quả và duyệt kết quả chỉ cảnh báo (WARN) | D-1a | Phân quyền-SoD | P2 | Hồ sơ có assessment.record và approve | 1. Lưu bộ quyền | Chỉ cảnh báo, lưu được | T-0808-sod-warn.png | - |
| TC-TR-0809 | manage_all cộng approve không có luật BLOCK | D-8, A-1 | KNOWN-GAP | P2 | Người giữ hai quyền | 1. Soạn đề A, duyệt đề B do chính mình soạn | Không bị chặn khi lưu bộ quyền (quyết định D-8); duyệt đề của chính mình vẫn bị chặn theo bản ghi nếu có | T-0809-manageall.png | - |
| TC-TR-0810 | Exam pack phát cho từng người, hết hạn | TrainingExamPackService | Chức năng | P2 | Bài thi trực tuyến | 1. Phát exam pack<br>2. Mở sau thời gian | TRAINING_EXAM_EXPIRED khi quá hạn, TRAINING_EXAM_ATTEMPT_USED khi làm lại | T-0810-exam-expired.png | - |
| TC-TR-0811 | Thi trực tuyến và nộp bài | TrainingExamService | Chức năng | P2 | Trainee có bài thi | 1. Bắt đầu, trả lời, nộp | Điểm chấm tự động hoặc chờ trainer, audit TRAINING_EXAM_SUBMITTED | T-0811-exam-online.png | - |
| TC-TR-0812 | Phiên bản mới của bài kiểm tra không làm mất bài cũ | TRAINING_ASSESSMENT_NEW_VERSION | Chức năng | P2 | Bài đã Approved | 1. Tạo phiên bản mới<br>2. Obsolete bản cũ đang dùng | Bản cũ chỉ Obsolete khi hợp lệ (TRAINING_ASSESSMENT_CANNOT_OBSOLETE nếu đang dùng) | T-0812-new-version.png | - |

### Nhóm 09. Phân quyền động, SoD, truy cập trực tiếp API, phạm vi, màn nhân viên (18 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-0901 | Trainee chỉ có training.self.view | PERM | Phân quyền-SoD | P1 | trainee.test1 | 1. Mở /training-management/activities, /matrix, /compliance, /requirements | Thanh menu chỉ có My Training, các route khác Access Denied | T-0901-trainee-denied-<route>.png | - |
| TC-TR-0902 | API trực tiếp bị từ chối khi thiếu quyền | PERM | Phân quyền-SoD | P1 | Token trainee.test1 | 1. GET/POST /training/activities, /training/matrix, /training/compliance/summary, /training/records | 403 mọi trường hợp, không rò dữ liệu | T-0902-api-403.png | curl có token |
| TC-TR-0903 | dco.test1 chỉ 7 quyền xem | PERM | Phân quyền-SoD | P1 | dco.test1 | 1. Thử Create activity, Confirm list, Start, Postpone | Nút ẩn, API 403 | T-0903-dco-readonly.png | - |
| TC-TR-0904 | trainer.test1 chỉ tiến hành và chấm | PERM | Phân quyền-SoD | P1 | trainer.test1 | 1. Mở Conduct, ghi điểm danh, chấm<br>2. Thử Confirm list và Submit for Approval | Làm được phần conduct/record, bị chặn phần organize | T-0904-trainer-scope.png | - |
| TC-TR-0905 | Người có tên trong flow đọc được activity | DEC-12-04-01 | Phân quyền-SoD | P1 | User không có activity.view nhưng là giảng viên hoặc approver | 1. Mở activity của mình<br>2. Mở activity khác | Đọc được activity có tên mình, activity khác 403 | T-0905-named.png | - |
| TC-TR-0906 | Phạm vi phòng ban: người cùng bộ phận | Dept visibility | Phân quyền-SoD | P1 | Trưởng QC (uat31.head.qc) và activity QA | 1. Mở danh sách và chi tiết activity QA | Chỉ thấy activity của bộ phận mình (trừ activity có tên mình), activity khác không xuất hiện trong danh sách và 404/403 chi tiết | T-0906-dept-scope.png | - |
| TC-TR-0907 | Quyền xem toàn nhà máy (scope.all) | Training scope | Phân quyền-SoD | P2 | User có training.scope.all | 1. Mở danh sách | Thấy mọi bộ phận | T-0907-scope-all.png | - |
| TC-TR-0908 | Người đã ngừng/khóa không thao tác | Account | Phân quyền-SoD | P1 | Tài khoản Suspended | 1. Đăng nhập, dùng token cũ | Đăng nhập bị từ chối, token cũ hết hiệu lực | T-0908-suspended.png | - |
| TC-TR-0909 | Chỉ Administrator gán quyền | V983 | Phân quyền-SoD | P1 | approver.test1 (không phải admin) | 1. Mở Access Profiles, thử gán quyền training | Không có nút hoặc 403 | T-0909-admin-only.png | - |
| TC-TR-0910 | Quyền cấp tự do, không khóa cứng theo chức danh | feedback authz | Phân quyền-SoD | P2 | Người có chức danh khác | 1. Cấp training.matrix.approve cho một Trưởng khác (cần admin ký) | Cấp được, người đó duyệt được ma trận | T-0910-flexible.png | - |
| TC-TR-0911 | Hai người cùng thao tác sau khi quyền bị thu hồi | Cache quyền | Đồng thời | P2 | Hai phiên | 1. Admin thu hồi quyền khi người kia đang mở<br>2. Người kia thực hiện thao tác | Thao tác bị từ chối ở máy chủ (có thể cần làm mới quyền, ghi lại độ trễ) | T-0911-revoked.png | - |
| TC-TR-0912 | Self-service: nhân viên chỉ thấy bản ghi của mình | MyTraining | Phân quyền-SoD | P1 | trainee.test1 | 1. My Training > Tasks, Records<br>2. Đổi tham số ID trên API sang người khác | Chỉ của mình, người khác 403/404 | T-0912-self-only.png | - |
| TC-TR-0913 | Participation page chỉ cho người được mời | S5 | Phân quyền-SoD | P1 | trainee.test2 không có trong buổi | 1. Mở /participations/<id của trainee.test1> | 403/404, không lộ người khác | T-0913-participation-other.png | - |
| TC-TR-0914 | Chữ ký người duyệt bắt buộc ký điện tử thật | SOP.0013 | Phân quyền-SoD | P1 | Approver | 1. Approve rồi nhập sai mật khẩu ba lần | Từ chối, không đổi trạng thái, có khóa/giới hạn tốc độ theo cấu hình | T-0914-esign-fail.png | Không xóa khóa Redis |
| TC-TR-0915 | Người duyệt vắng được thay | training.approval.reassign | Chức năng | P2 | PENDING_APPROVAL | 1. Reassign approver có lý do | Người mới thay, audit TRAINING_APPROVER_REASSIGNED | T-0915-reassign.png | - |
| TC-TR-0916 | Cặp BLOCK ma trận và hồ sơ giấy | RA_SOAT 5.2 | Phân quyền-SoD | P1 | admin | 1. Segregation of Duties xem 3 luật BLOCK (matrix, paper, question bank) | Hiện đủ ba | T-0916-sod-list.png | - |
| TC-TR-0917 | Cặp requirement prepare và approve không có luật | D-1a | Phân quyền-SoD | P2 | admin | 1. Tạo bộ có hai quyền | Lưu được, vẫn bị chặn theo bản ghi (TC-TR-0122) | T-0917-requirement-pair.png | - |
| TC-TR-0918 | Người duyệt ma trận không phải người chuẩn bị | matrix | Phân quyền-SoD | P1 | User có cả prepare và approve | 1. Chuẩn bị rồi tự duyệt | Ghi nhận thực tế: chủ dự án từ chối chặn tự duyệt ma trận cấp cao (12/12), ma trận thường kiểm | T-0918-matrix-self.png | - |

### Nhóm 10. Biên, đồng thời, hủy giữa chừng, lỗi (24 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-1001 | Tên activity dài và có dấu tiếng Việt | Biên | Biên | P2 | User organize | 1. Tên chủ đề 200 ký tự, có dấu "ặ ữ ự" | Hiển thị đúng ở danh sách, APD, e-mail; quá dài bị từ chối rõ | T-1001-long-name.png | - |
| TC-TR-1002 | Dữ liệu rỗng: activity không người, không session, không tài liệu | Biên | Âm tính | P1 | Activity mới | 1. Confirm list, Submit, Notify khi trống | TRAINING_LIST_EMPTY, TRAINING_MATERIALS_REQUIRED, thông báo cụ thể | T-1002-empty.png | - |
| TC-TR-1003 | Thêm trùng người, trùng session | Biên | Âm tính | P2 | Participants | 1. Thêm cùng người hai lần | Không trùng, báo rõ | T-1003-dup-person.png | - |
| TC-TR-1004 | Ngày trong quá khứ và ngày kết thúc trước ngày bắt đầu | TRAINING_DATE_RANGE_INVALID | Âm tính | P2 | Session | 1. Nhập lịch sai | TRAINING_DATE_RANGE_INVALID / DATE_INVALID | T-1004-date.png | - |
| TC-TR-1005 | Hai người cùng sửa một activity (phiên bản) | Đồng thời | Đồng thời | P1 | Hai trình duyệt | 1. A và B sửa, A lưu rồi B lưu | B nhận TRAINING_ACTIVITY_VERSION_CHANGED, không ghi đè | T-1005-concurrent-edit.png | - |
| TC-TR-1006 | Hai người cùng duyệt một bước | Đồng thời | Đồng thời | P1 | Hai approver cùng quyền | 1. Cùng bấm Approve | Chỉ một chữ ký được ghi, người kia nhận TRAINING_ACTIVITY_INVALID_STATE/TRANSITION | T-1006-concurrent-approve.png | - |
| TC-TR-1007 | Hai người cùng Start Training | Đồng thời | Đồng thời | P2 | Hai phiên | 1. Bấm Start đồng thời | Một thành công, một báo trạng thái đã đổi | T-1007-concurrent-start.png | - |
| TC-TR-1008 | Gửi thông báo mời hai lần liên tiếp | TRAINING_NOTIFICATIONS_IN_PROGRESS | Đồng thời | P1 | Bulk đang chạy | 1. Bấm Send lần hai | TRAINING_NOTIFICATIONS_IN_PROGRESS, không gửi trùng | T-1008-notify-dup.png | - |
| TC-TR-1009 | Lưu cùng một idempotency key | TRAINING_IDEMPOTENCY_REQUIRED | Đồng thời | P2 | API | 1. Gửi hai lần cùng khóa | Chỉ xử lý một lần, thiếu khóa thì bị từ chối | T-1009-idem.png | - |
| TC-TR-1010 | Hủy giữa chừng: hủy khi người đang ký | Hủy | Đồng thời | P2 | A đang ký điện tử | 1. B hủy activity | Ký của A bị từ chối, activity CANCELLED | T-1010-cancel-race.png | - |
| TC-TR-1011 | Người học bị khóa giữa chừng | Account | Biên | P1 | Activity đang chạy, một trainee bị Suspended | 1. Điểm danh và chấm người đó | Người bị khóa vẫn thấy Absent, không gửi nhắc, không được thêm vào bổ sung | T-1011-suspended-trainee.png | - |
| TC-TR-1012 | Người dùng nghỉ việc có tên trong activity cũ | APD.0117 | Biên | P2 | Terminated | 1. Xuất APD.0117 cũ | Tên vẫn hiện, "Vắng mặt", lý do ở Audit Trail không ở biểu mẫu | T-1012-left.png | - |
| TC-TR-1013 | Giảng viên bị khóa sau khi Notified | A-6 | Biên | P2 | Activity NOTIFIED, trainer Suspended | 1. Start Training | Chặn hoặc cảnh báo; ghi nhận hành vi (activity NOTIFIED không kiểm lại khi Start) | T-1013-trainer-locked.png | - |
| TC-TR-1014 | Trưởng bộ phận được đổi trong lúc chờ duyệt | Biên | Biên | P2 | Cặp approver có Trưởng bộ phận | 1. Đổi Trưởng trên Departments<br>2. Mở activity | Cặp đã chọn giữ nguyên, Reassign xử lý | T-1014-head-changed.png | - |
| TC-TR-1015 | Retraining vượt giới hạn nhưng không có Trưởng | A-10 | Biên | P2 | Bộ phận không có Trưởng | 1. Trượt vượt giới hạn | Không thông báo, không lỗi (không có audit, xem TC-TR-1406) | T-1015-no-head.png | - |
| TC-TR-1016 | Quên thao tác: không Finish sau khi chấm | Nhắc | Thông báo | P2 | Đã chấm, chưa Finish | 1. Chờ nhắc 7 ngày làm việc | Nhắc gửi kết quả đến organizer và QA, đánh dấu trễ | T-1016-forgot.png | - |
| TC-TR-1017 | Quên điểm danh | Nhắc | Thông báo | P3 | Session đã quá ngày, chưa ai ghi điểm danh | 1. Chạy nhắc việc 2. Chạy lần hai trong tuần 3. Ghi điểm danh rồi chạy lại | Nhắc người tổ chức và người dạy (TRAINING_ATTENDANCE_NOT_RECORDED), mỗi người một lần mỗi tuần, hết nhắc khi đã ghi điểm danh; không nhắc cho tự đọc (17/12/2026) | T-1017-forgot-att.png | - |
| TC-TR-1018 | Tải file lớn hoặc sai định dạng cho tài liệu | TRAINING_FILE_REJECTED | Âm tính | P2 | Training Materials | 1. Tải .exe, file rỗng, file lớn | TRAINING_FILE_REJECTED / TOO_LARGE, không lưu | T-1018-file.png | - |
| TC-TR-1019 | Danh sách lớn 200 người phân trang phía máy chủ | feedback frontend | Biên | P2 | 200 người | 1. Mở Participants, tìm kiếm và phân trang | Lọc và phân trang phía máy chủ, không treo | T-1019-large-list.png | - |
| TC-TR-1020 | Đổi ngôn ngữ giữa lúc đang sửa form | feedback language | Biên | P3 | Form dở | 1. Đổi EN sang VI | Dữ liệu đã nhập không mất | T-1020-language-form.png | - |
| TC-TR-1021 | Rời trang khi form dở | useLeaveGuard | Biên | P2 | Form có thay đổi | 1. Bấm menu khác | Cảnh báo rời trang, chọn ở lại giữ dữ liệu | T-1021-leave.png | - |
| TC-TR-1022 | Hết hạn phiên khi đang ký | Session | Biên | P2 | Token hết hạn | 1. Ký điện tử sau khi phiên hết | Yêu cầu đăng nhập lại, không mất dữ liệu đã lưu | T-1022-session.png | - |
| TC-TR-1023 | Tháng 12 chuyển sang tháng 1 | REQ-TR-044 | Biên | P2 | Dòng tháng 12 chưa xong | 1. Chạy scheduler tháng 1 | Dời sang tháng 1 năm sau, giữ tháng gốc | T-1023-dec-jan.png | - |
| TC-TR-1024 | Hạn 31/12 phiếu năm sau | REQ-TR-032 | Thông báo | P2 | Phiếu năm sau chưa duyệt | 1. Mô phỏng 30 ngày trước hạn và quá hạn | Nhắc REQUIREMENT_DUE 30 ngày trước hạn; sau hạn nhắc hằng tuần đến hết năm, không ngừng khi quá hạn (quyết định 16/12/2026) | T-1024-1231.png | - |

### Nhóm 11. Xuất file biểu mẫu (17 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-1101 | APD.0117 đầy đủ trường | REQ-TR 3.6 | Chức năng | P1 | Activity có 2 session | 1. Xuất APD.0117 từ Print attendance sheet | Có mã (header), nội dung, bộ phận, loại, bảng chủ đề, danh sách, kết quả, đào tạo lại, người lập, giảng viên, DCO-QA | T-1101-apd117.png | File Word/PDF |
| TC-TR-1102 | APD.0117 cột Ngày thực hiện | Q12, D-12 | Chức năng | P1 | Một session đã tổ chức, một chưa | 1. Xuất | Ngày dạng dd/MM/yyyy cho buổi đã tổ chức, trống cho buổi chưa | T-1102-apd117-date.png | - |
| TC-TR-1103 | APD.0117 mẫu cũ và mẫu thay thế | Q12 | Biên | P3 | Hai mẫu bật | 1. Xuất bằng cả hai | Cùng quy tắc ngày | T-1103-apd117-templates.png | - |
| TC-TR-1104 | APD.0009 có chân trang | REQ-TR-049 | Chức năng | P2 | Bản in giấy | 1. Mở file Word | Có Sign/Date và câu tuân thủ; quan sát có mã đào tạo trên mỗi trang không (B-8) | T-1104-apd9-footer.png | - |
| TC-TR-1105 | APD.0009 nhiều chủ đề liệt kê đầy đủ | APD.0009 | Chức năng | P2 | Session 3 chủ đề | 1. Tải bản | Tất cả chủ đề ở đầu bài | T-1105-apd9-topics.png | - |
| TC-TR-1106 | APD.0011 có chữ ký người lập trước người duyệt | F7, B-5 | Chức năng | P1 | Ma trận đã ký | 1. Xuất APD.0011 | Khối người lập đứng trước người duyệt, đủ cột | T-1106-apd11.png | - |
| TC-TR-1107 | APD.0014 trường dữ liệu | REQ-TR 3.3 | Chức năng | P1 | Người có bản ghi | 1. Xuất APD.0014 | Mã nhân viên, họ tên, ngày vào, lịch sử (mã, phiên bản, ngày, mã đào tạo), không điểm | T-1107-apd14.png | - |
| TC-TR-1108 | APD.0024 bản giao việc bình thường | Q7 | Chức năng | P1 | Đã học đủ | 1. Xuất | Câu "Đã hoàn thiện đào tạo theo ma trận" có | T-1108-apd24-normal.png | - |
| TC-TR-1109 | APD.0024 ngoại lệ đã duyệt | Q7, D-7 | Chức năng | P1 | Có ngoại lệ | 1. Xuất và in giấy | Dòng "Giao việc theo ngoại lệ đã duyệt" kèm người duyệt và lý do thay câu mặc định | T-1109-apd24-exception.png | - |
| TC-TR-1110 | APD.0024 Draft thiếu đào tạo | Q7 | Âm tính | P1 | Draft thiếu, chưa ngoại lệ | 1. Xuất, in giấy | TRAINING_MATRIX_INCOMPLETE ở cả hai | T-1110-apd24-draft.png | - |
| TC-TR-1111 | APD.0024 chức danh QM, QP, Trưởng | F5, B-2 | Chức năng | P2 | Người nhận chức vụ "QM" hoặc "Trưởng ca" | 1. Xuất | Ô Assignor ghi chức danh người giao đúng | T-1111-apd24-titles.png | - |
| TC-TR-1112 | APD.0108 một danh sách một bộ phận | 3.5 | Chức năng | P1 | Tự đọc | 1. Xuất APD.0108 | Bộ phận, mã tài liệu, người, ngày đọc, khối Trưởng phòng, Remarks | T-1112-apd108.png | - |
| TC-TR-1113 | APD.0118 đủ khối | 3.7 | Chức năng | P1 | Yêu cầu đã duyệt | 1. Xuất | Year, Request No, 2 ô loại, dòng, 3 chữ ký | T-1113-apd118.png | - |
| TC-TR-1114 | Sổ cấp mã (FRM.0044) trên màn hình | B-12 | Chức năng | P2 | Number Allocation Log | 1. Lọc theo bộ phận | Đủ Bộ phận, Ngày, mã, SOP, chủ đề, số buổi, ghi chú, mã hủy vẫn còn | T-1114-frm44.png | - |
| TC-TR-1115 | Tên file tải xuống dễ đọc, không UUID | feedback download | Chức năng | P2 | Mọi file xuất | 1. Xem tên file tải xuống | Tên đọc được kèm thời gian xuất, không UUID | T-1115-file-names.png | - |
| TC-TR-1116 | Watermark bản in "For only information" | REQ-TR-043 | Chức năng | P2 | Bản FOR INFO của tài liệu | 1. Xem trong Training Materials bằng viewer | Có watermark, xem bằng EmbedPDF viewer không dùng Chrome viewer | T-1116-watermark.png | - |
| TC-TR-1117 | Export batch hồ sơ hàng loạt | TRAINING_EXPORT_BATCH | Chức năng | P3 | Record Exports | 1. Tạo batch rỗng, quá lớn, bình thường | BATCH_EMPTY, TOO_LARGE, thành công có kiểm tính toàn vẹn | T-1117-batch.png | - |

### Nhóm 12. Thông báo, nhắc nhở, scheduler (16 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-1201 | Thông báo mời N-06 | N-06 | Thông báo | P1 | Activity NOTIFIED | 1. Mở inbox người học và Mailhog | Có thông báo và e-mail đúng ngôn ngữ người nhận, ngày dd/MM/yyyy HH:mm | T-1201-invited.png | - |
| TC-TR-1202 | Thông báo hoãn N-10 | N-10 | Thông báo | P1 | Sau Postpone | 1. Mở inbox | Người học và giảng viên nhận, nêu lý do | T-1202-postponed.png | - |
| TC-TR-1203 | Thông báo nội dung chờ duyệt N-09 | N-09 | Thông báo | P1 | Submit for Approval | 1. Mở inbox approver 1 | Chỉ approver được chọn nhận, một lần | T-1203-pending-approval.png | - |
| TC-TR-1204 | Thông báo không đạt N-15 | N-15 | Thông báo | P1 | Failed | 1. Mở inbox người học và quản lý bộ phận | Nhận đúng người phải hành động, không gửi giảng viên | T-1204-failed.png | - |
| TC-TR-1205 | Thông báo người vắng cần học bù N-16 | N-16 | Thông báo | P2 | Absent | 1. Mở inbox | Organizer và người vắng nhận | T-1205-makeup.png | - |
| TC-TR-1206 | Gửi danh sách cho QA trong ngày N-11 | N-11, REQ-TR-042 | Thông báo | P2 | SOP mới | 1. Chờ cuối ngày không gửi | Nhắc cùng ngày, đánh dấu trễ | T-1206-send-qa.png | - |
| TC-TR-1207 | Cập nhật ngày hoàn thành trong ngày N-12 | N-12 | Thông báo | P2 | Nhận danh sách | 1. Chờ cuối ngày | Nhắc DCO-QA | T-1207-complete-date.png | - |
| TC-TR-1208 | Hạn gửi kết quả 7 ngày làm việc N-14 | N-14 | Thông báo | P2 | Chấm xong | 1. Chờ 7 ngày làm việc (kể lễ nếu cấu hình) | Nhắc và đánh dấu trễ | T-1208-7days.png | - |
| TC-TR-1209 | Giao việc chờ ký N-18 | N-18 | Thông báo | P2 | Bản giao việc pending | 1. Mở inbox | Chờ ký và đã nhận có thông báo | T-1209-job.png | - |
| TC-TR-1210 | Hồ sơ cá nhân gửi Trưởng, nhắc in hằng năm N-20 | N-20 | Thông báo | P3 | Cuối năm | 1. Chạy job | Gửi bản mềm cho Trưởng, nhắc QA in | T-1210-records.png | - |
| TC-TR-1211 | Cấu hình thông báo Training Notifications | Admin | Chức năng | P2 | admin | 1. Notifications Administration, sửa mẫu EN và VI một sự kiện | Lưu, audit cũ/mới, thông báo mới dùng mẫu mới | T-1211-notif-admin.png | - |
| TC-TR-1212 | Thông báo bắt buộc không tắt được | mandatory | Chức năng | P3 | admin | 1. Tắt kênh e-mail của sự kiện bắt buộc | Bị chặn | T-1212-mandatory.png | - |
| TC-TR-1213 | Mỗi thông báo gửi một lần, không trùng | feedback no blanket | Thông báo | P1 | Một thao tác | 1. Kiểm số thông báo trong outbox | Đúng 1 thông báo cho mỗi người cần hành động | T-1213-once.png | Đọc outbox |
| TC-TR-1214 | Thông báo theo ngôn ngữ người nhận | KE_HOACH 26/11 | Thông báo | P2 | Hai người nhận EN và VI | 1. Gửi cùng sự kiện | E-mail EN cho người EN, VI cho người VI, từ dùng "rà soát" | T-1214-language.png | - |
| TC-TR-1215 | Scheduler 06:30 chạy một lần mỗi ngày | TrainingReminderScheduler | Thông báo | P1 | Môi trường test, kích hoạt job | 1. Chạy job hai lần cùng ngày | Lần hai không gửi trùng (khóa Redis) | T-1215-scheduler-once.png | Đọc log |
| TC-TR-1216 | Số ngày nhắc hằng năm trước 31/12 | N-03 | Thông báo | P2 | Phiếu chưa duyệt | 1. Mô phỏng 30 ngày | Nhắc điều phối viên, TP QA, QM | T-1216-annual.png | - |

### Nhóm 13. Chữ ký điện tử, Audit Trail, ngôn ngữ (12 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-1301 | E-sign mật khẩu đúng | SOP.0013 | Chức năng | P1 | Bất kỳ bước ký | 1. Nhập đúng mật khẩu | Ký thành công, ghi tên, ý nghĩa, thời gian, ESIG số | T-1301-esign-ok.png | - |
| TC-TR-1302 | E-sign mật khẩu sai | SOP.0013 | Âm tính | P1 | Như 1301 | 1. Nhập sai | Từ chối, không đổi trạng thái, thông báo không lộ thông tin | T-1302-esign-wrong.png | - |
| TC-TR-1303 | Token ký một lần | SOP.0013 | Âm tính | P1 | Token đã dùng | 1. Gửi lại cùng token qua API | Bị từ chối | T-1303-token-replay.png | - |
| TC-TR-1304 | Audit hành động ngắn | feedback audit action | Audit | P1 | Một vòng đời | 1. Mở tab Audit Trail | Hành động là động từ ngắn như "Obsoleted", "Started", không lặp tên đối tượng | T-1304-audit-actions.png | - |
| TC-TR-1305 | Audit có giá trị cũ và mới | feedback audit old/new | Audit | P1 | Sửa session, ma trận, setting | 1. Xem chi tiết audit | Có cũ và mới, không dòng "không đổi", không giá trị rỗng lặp | T-1305-audit-diff.png | - |
| TC-TR-1306 | Audit không UUID, có số AUD | AUDIT_NUMBER | Audit | P1 | Mở Audit Trail | 1. Xem cột đối tượng và mã | Số nghiệp vụ và mã AUD, không UUID | T-1306-audit-numbers.png | - |
| TC-TR-1307 | Audit phân biệt người làm và hệ thống làm | §4.2 | Audit | P1 | Chuyển tháng tự động | 1. Xem audit dòng chuyển | Người làm "System", có lý do | T-1307-audit-system.png | - |
| TC-TR-1308 | Audit bộ lọc theo module "Training Management" | feedback module names | Audit | P2 | Audit Trail view | 1. Lọc theo module | Chọn Training Management, tên module không phải mã khóa | T-1308-audit-filter.png | - |
| TC-TR-1309 | Audit cho các sự kiện bảng 4.2 | §4.2 | Audit | P1 | Sau chạy toàn bộ nhóm 03 | 1. Đối chiếu từng sự kiện: cấp mã, đổi giảng viên, hoãn, hủy, bổ sung, thêm/bớt người, tải tài liệu, chấm, gửi QA | Mỗi sự kiện có bản ghi (xem TC-TR-1406 cho phần chưa ghi) | T-1309-audit-coverage.png | - |
| TC-TR-1310 | Bật tiếng Việt: thuật ngữ SOP | feedback vietnamese | Chức năng | P2 | Người dùng ngôn ngữ VI | 1. Duyệt các màn activity, ma trận | Trưởng bộ phận, rà soát, phiên bản, ban hành, không "xem xét" | T-1310-vi-terms.png | - |
| TC-TR-1311 | Tên dữ liệu người nhập giữ nguyên, không dịch | feedback no translating data | Chức năng | P3 | Chủ đề tên tiếng Anh | 1. Đổi sang VI | Tên chủ đề, bộ phận, người giữ nguyên | T-1311-no-translate.png | - |
| TC-TR-1312 | Badge trạng thái thống nhất màu | feedback badge | Chức năng | P3 | Danh sách activity | 1. Xem các trạng thái | Màu đúng bảng statusColors, không chấm tròn | T-1312-badges.png | - |

### Nhóm 14. KNOWN-GAP (đã biết, tester xác nhận hành vi hiện tại, không tính lỗi mới) (20 TC)

| ID | Tiêu đề | Nguồn | Loại | Ưu | Tiền ĐK | Các bước | Kết quả mong đợi | Ảnh cần chụp | Xác minh phụ |
|---|---|---|---|---|---|---|---|---|---|
| TC-TR-1401 | B-6 Mã ở header APD.0024 | B-6 | KNOWN-GAP | P3 | Bản giao việc | 1. Xuất APD.0024 | Header ghi mã biểu mẫu (APD.0024.02) thay vì mã nhân viên; bản giấy không ghi chức danh người giao | T-1401-b6.png | - |
| TC-TR-1402 | A-13 Danh sách thiếu của đào tạo định kỳ chỉ gồm người của bộ phận tổ chức | A-13, D-9, D-14, D-14a | Chức năng | P2 | Periodic của một bộ phận | 1. Confirm Attendee List | Chỉ người của bộ phận tổ chức (và người giữ vị trí thuộc bộ phận); cả nhà máy khi bộ phận tổ chức là QA hoặc HR, hoặc buổi có unit HR/QA; người Suspended có mặt và có nhãn Suspended, người Terminated không (17/12/2026) | T-1402-a13.png | - |
| TC-TR-1403 | B-7 Ô Trưởng phòng QA trên APD.0014 | B-7 | KNOWN-GAP | P2 | Người có record.export không phải TP QA | 1. Ký ô Trưởng phòng QA | Ký được vì chỉ cần record.export | T-1403-b7.png | - |
| TC-TR-1404 | B-8 APD.0009 thiếu mã đào tạo ở chân mỗi trang | B-8 | KNOWN-GAP | P2 | Bản in | 1. Mở bản in | Chỉ có QR và Sign/Date, không mã đào tạo đọc được mỗi trang | T-1404-b8.png | - |
| TC-TR-1405 | B-10 Dòng chân trang "complies with requirement of APD" bị bỏ | B-10 | KNOWN-GAP | P3 | File xuất | 1. Mở file | Không có dòng tuân thủ; APD.0118 gốc ghi nhầm APD.0027 | T-1405-b10.png | - |
| TC-TR-1406 | B-15 Không audit khi bị chặn bởi SoD và vượt giới hạn đào tạo lại | B-15 | KNOWN-GAP | P2 | Cố gán cặp BLOCK, trượt vượt giới hạn | 1. Xem Audit Trail | Không có bản ghi audit cho hai sự kiện này | T-1406-b15.png | - |
| TC-TR-1407 | N-13 Quá 10 ngày của đào tạo tài liệu mới hoặc nâng phiên bản | N-13, Q4 | Thông báo | P3 | Activity quá 10 ngày, phiên bản còn PENDING_TRAINING | 1. Chạy nhắc việc | Báo một lần cho mỗi người: giảng viên, Trưởng bộ phận tổ chức, người QA nhận danh sách (TRAINING_TERM_PASSED, có tiếng Việt); không nhắc trước hạn riêng (SOP 5.1.3 viết "nên" 10 ngày) (17/12/2026) | T-1407-n13.png | - |
| TC-TR-1408 | N-03 Quá hạn 31/12 ngừng nhắc | N-03 | KNOWN-GAP | P3 | Phiếu quá hạn | 1. Chạy scheduler | Không còn nhắc sau hạn | T-1408-n03.png | - |
| TC-TR-1409 | N-08 Không có thông báo chuẩn bị thiết bị buổi thực hành | N-08 | KNOWN-GAP | P3 | Session Practical | 1. Notify | Chỉ có thông báo địa điểm, không có cho thiết bị | T-1409-n08.png | - |
| TC-TR-1410 | N-19 Chữ ký mẫu chờ xác nhận không gửi thông báo | N-19 | KNOWN-GAP | P3 | Specimen submitted | 1. Xem inbox Trưởng | Không có thông báo | T-1410-n19.png | - |
| TC-TR-1411 | N-22 Vắng trên 6 tháng chỉ tự phát hiện khi tài khoản tạm ngưng rồi mở lại | N-22 | KNOWN-GAP | P3 | Vắng dài không khóa | 1. Xem Personnel Reviews | Phải mở tay | T-1411-n22.png | - |
| TC-TR-1412 | N-18 Không có thông báo "đủ điều kiện giao việc" | N-18 | KNOWN-GAP | P3 | Người vừa đủ ma trận | 1. Xem inbox Trưởng | Chỉ có thông báo chờ ký/đã nhận | T-1412-n18.png | - |
| TC-TR-1413 | A-7 Nhãn "Trưởng Đơn vị" và trưởng bộ phận bất kỳ dạy mọi chủ đề | A-7 | KNOWN-GAP | P3 | Trưởng một bộ phận khác | 1. Đặt làm giảng viên chủ đề không liên quan | Được chấp nhận; nhãn VI là "Trưởng bộ phận" | T-1413-a7.png | - |
| TC-TR-1414 | 26 activity PENDING_APPROVAL trước khi nâng cấp | A-6 | KNOWN-GAP | P3 | Trainer không đạt quy tắc mới | 1. Mở activity | Chỉ còn cách Edit Content, mất chữ ký duyệt | T-1414-pending-old.png | - |
| TC-TR-1415 | SoD kiểm khi kích hoạt lại tài khoản | F1, quyết định 17/12/2026 | Chức năng | P3 | Tài khoản Suspended giữ cặp quyền BLOCK | 1. Quét SoD 2. Kích hoạt lại 3. Gỡ một hồ sơ rồi kích hoạt lại | Quét thấy người Suspended; kích hoạt lại bị từ chối 409 kèm tên luật; sau khi gỡ thì kích hoạt được (17/12/2026) | T-1415-inactive-sod.png | - |
| TC-TR-1416 | Q3 chỉ một vài buổi đã tổ chức vẫn dời cả dòng | Q3 | KNOWN-GAP | P3 | Dòng 3 buổi, 1 đã tổ chức | 1. Chạy scheduler | Dòng bị dời | T-1416-partial.png | - |
| TC-TR-1417 | Khóa Notified: mã lỗi | Run24 | Chức năng | P3 | Activity NOTIFIED | 1. Thử thao tác bị khóa bằng API | 409 TRAINING_ACTIVITY_INVALID_TRANSITION khi sửa tài liệu, 409 TRAINING_ACTIVITY_INVALID_STATE khi thêm người; không còn 403 POLICY_NOT_CONFIGURED (đã chạy 17/12/2026) | T-1417-403.png | - |
| TC-TR-1418 | FRM.0044 và FRM.0007 giữ giấy, không xuất file | D-FRM-1/2 | KNOWN-GAP | P3 | Number Allocation Log | 1. Tìm nút xuất | Không có xuất FRM.0044 | T-1418-frm.png | - |
| TC-TR-1419 | Danh sách đã xác nhận: thêm người và session | Run24, V847 | Chức năng | P3 | List confirmed | 1. Thêm người 2. Thêm session mới 3. Cancel session | Thêm người bị chặn 409 TRAINING_LIST_LOCKED; thêm session vẫn được (200) nhưng người trong session mới phải đi lối đào tạo bù hoặc đào tạo mới; Cancel session và Repeat là lối thoát (đã chạy 17/12/2026) | T-1419-session.png | - |
| TC-TR-1420 | Lặp theo ngày chưa có | PLAN-TR-005 | KNOWN-GAP | P3 | Activity | 1. Tìm Repeat | Không có chức năng | T-1420-repeat.png | - |

## 6. Thống kê

| Nhóm | Số TC |
|---|---|
| 00 Chuẩn bị và kiểm tra khói (smoke) | 6 |
| 01 Thiết lập nền (Training Settings, Work Position, Ma trận, Yêu cầu, Giảng viên, Mã) | 28 |
| 02 Phân công từ tài liệu, Training Compliance, thông báo | 10 |
| 03 Vòng đời Activity (happy path): Draft, Pending Approval, Notified, Prepare, Start, Session, Điểm danh, Đánh giá, Close | 49 |
| 04 Tự đọc (Self-reading, APD.0108, điện tử) | 14 |
| 05 Paper-first (in APD, transcribe, verify) | 9 |
| 06 Đánh giá, không đạt, đào tạo lại, bù, bổ sung | 22 |
| 07 Giao việc (APD.0024), chữ ký mẫu, hồ sơ cá nhân, chuyển vị trí | 16 |
| 08 Question bank, Exam pack, đề thi | 12 |
| 09 Phân quyền động, SoD, truy cập trực tiếp API, phạm vi, màn nhân viên | 18 |
| 10 Biên, đồng thời, hủy giữa chừng, lỗi | 24 |
| 11 Xuất file biểu mẫu | 17 |
| 12 Thông báo, nhắc nhở, scheduler | 16 |
| 13 Chữ ký điện tử, Audit Trail, ngôn ngữ | 12 |
| 14 KNOWN-GAP (đã biết, tester xác nhận hành vi hiện tại, không tính lỗi mới) | 20 |
| Tổng | 273 |

| Loại | Số TC |
|---|---|
| Chức năng | 110 |
| Âm tính | 35 |
| Phân quyền-SoD | 33 |
| Biên | 32 |
| Thông báo | 25 |
| KNOWN-GAP | 23 |
| Đồng thời | 8 |
| Audit | 7 |

## 7. Ma trận phủ SOP.0003 (mục 5.x về TC)

| Mục SOP | Nội dung | Test case |
|---|---|---|
| 5.1 | Điều kiện giảng viên, loại và hình thức đào tạo | 0124-0126, 0316, 0346, 0347, 1013, 1413 |
| 5.1.1 | Loại: ban đầu, định kỳ, đột xuất, bên ngoài, đào tạo lại, vắng trên 6 tháng | 0128, 0301, 0346, 0622, 0615 |
| 5.1.2 | Hình thức tự đọc, tập trung, kết hợp, thực hành | 0311, 0347, 0401, 0502 |
| 5.1.3 | Hạn 10 ngày | 0209, 1407 |
| 5.1.4 | Mã TRN, hậu tố a b c, sổ cấp mã | 0127, 0301, 0302, 0611, 0612, 1114 |
| 5.2 | Lưu đồ tổng thể | 0301-0341 (chuỗi) |
| 5.3.1 | Ma trận, đánh giá tác động, cập nhật khi đổi JD | 0108-0118, 0111, 0112, 0204, 0205 |
| 5.3.2 | Yêu cầu đào tạo APD.0118, nội dung hằng năm, 31/12 | 0119-0123, 1024, 1113, 1216 |
| 5.3.3 | Cấp mã, hoãn giữ mã | 0301, 0335, 0336, 1114 |
| 5.3.4 | Danh sách APD.0117, người thiếu | 0303-0309, 0345, 1101, 1102, 1402 |
| 5.3.5 | Tài liệu, bài kiểm tra, duyệt nội dung | 0310, 0312-0321, 0801-0809 |
| 5.3.6 | Thông báo, tổ chức, gửi QA, tháng kế, phiên bản 01 | 0201-0203, 0322-0328, 0343, 0344, 1023, 1206, 1207 |
| 5.3.7 | Điểm danh, đánh giá, 70%, không đạt, bổ sung, tự đọc, 7 ngày | 0328-0341, 0401-0414, 0601-0621, 1208 |
| 5.3.8 | Giao việc APD.0024 | 0701-0709, 1108-1111 |
| 5.3.9 | Chữ ký mẫu FRM.0007 | 0710, 0711, 1410 |
| 5.3.10 | Hồ sơ cá nhân APD.0014, lưu 10 năm | 0712-0714, 1107, 1210 |
| 5.3.11 | Chuyển bộ phận, chuyển cơ sở | 0715, 0716 |
| 3 | Trách nhiệm, phân quyền, tách quyền | 0901-0918, 0804-0809, 0315, 0348 |
| Biểu mẫu | APD.0009, 0011, 0014, 0024, 0108, 0117, 0118, FRM.0044 | 1101-1117 |

## 8. Quyết định tự đặt (SOP không nói) và TC tương ứng

| Quyết định | Nội dung | TC |
|---|---|---|
| D-1 (Q1) | Chặn cứng soạn đề và duyệt đề ở bộ quyền | 0804-0807, 0809 |
| D-1a | Không khóa requirement prepare/approve, ghi kết quả/duyệt chỉ cảnh báo | 0122, 0808, 0917 |
| D-2 | admin giữ quyền để test | 0002, 0918 |
| D-3 (Q3) | Đã tổ chức đủ trong tháng thì không dời | 0343, 0344, 1416 |
| D-4 (Q4) | Giảng viên: học nội dung và (tham gia tài liệu, Trưởng bộ phận, hoặc quyền trainer.qualified) | 0124-0126, 0316 |
| D-5 (Q5) | Giới hạn đào tạo lại cấu hình, mặc định 2, chỉ thông báo | 0101-0104, 0605-0609, 1015 |
| D-6 (Q6) | Người thiếu trong danh sách phải có lý do, không chặn | 0304-0309 |
| D-7 (Q7) | APD.0024 ngoại lệ in người duyệt và lý do | 0704, 1109, 1110 |
| D-8 (Q8) | manage_all không có luật | 0809 |
| D-9 và D-14, D-14a | Người thiếu toàn nhà máy cho QA/HR | 0107, 0345 |
| D-10, D-15 | Tự đọc: mọi trainee đã đọc mới giữ tháng | 0410-0412 |
| D-11 | APD.0009/0117: Đào tạo lại cho người trượt, Đào tạo bù cho người vắng | 0614-0616 |
| D-12 | APD.0117 ngày thực hiện trống khi chưa tổ chức | 1102, 1103 |
| D-13, D-13a | Bổ sung đạt tính cho yêu cầu chỉ có tên chủ đề | 0617-0619 |
| D-16 (C2) | Đếm lần đào tạo lại theo khóa gộp | 0607 |
| DEC 23/11 | Hai người duyệt tuần tự | 0312-0320 |
| DEC 04/12 | Người trong flow đọc activity | 0905 |
| D-SRM-1..7 | Tự đọc điện tử, Cannot Read, người nghỉ dài | 0401-0414, 0208, 0413 |
| Quyết định 31/10 | Tài liệu hiệu lực khi còn người vắng; giao việc ngoại lệ | 0342, 0704 |
| V984 | Checklist phần A/B/C, điểm đạt | 0602 |

## 9. Điểm chưa rõ cần chủ sở hữu quyết (phát hiện khi lập test)

1. **Người tự duyệt bản ghi của mình khi giữ cả hai quyền** (0122, 0315, 0803, 0918). Tài liệu nói "chặn theo bản ghi" nhưng quyết định 12/12 từ chối chặn tự duyệt ma trận cấp cao và 13/12 không khóa requirement. Phương án: (A) giữ như hiện nay, mỗi loại bản ghi tự quy định, tester chỉ ghi nhận; (B) chặn theo bản ghi cho mọi loại, trừ ngoại lệ ghi Decision Log; (C) chỉ cảnh báo và ghi audit.
2. **Danh sách thiếu của đào tạo định kỳ gồm người mọi bộ phận** (1402, A-13). Phương án: (A) giới hạn theo bộ phận đích của phiếu; (B) giữ toàn nhà máy nhưng không bắt lý do cho bộ phận khác; (C) giữ như hiện nay.
3. **Khóa Notified trả 403 POLICY_NOT_CONFIGURED** thay vì mã nghiệp vụ (1417). Phương án: (A) thêm mã lỗi nghiệp vụ; (B) cấu hình policy; (C) chấp nhận.
4. **Ghi audit khi SoD chặn và khi vượt giới hạn đào tạo lại** (1406, B-15). Phương án: (A) ghi cả hai; (B) chỉ ghi SoD; (C) không ghi.
5. **Ô Trưởng phòng QA trên APD.0014** (1403, B-7). Phương án: (A) buộc là người giữ quyền TP QA; (B) giữ record.export; (C) thêm quyền riêng.
6. **Thông báo thiếu N-08, N-13, N-19, N-22** (1407-1411). Phương án chung: (A) bổ sung từng thông báo; (B) chỉ N-13 và N-19; (C) ghi là hạn chế đã chấp nhận.
7. **Dòng chân trang tuân thủ APD bị bỏ** (1405) và **chân trang APD.0009 thiếu mã đào tạo** (1404). Phương án: (A) thêm vào mẫu; (B) sửa SOP/biểu mẫu cho khớp; (C) giữ.
8. **Tên người giao trên APD.0024 và mã header** (1401). Phương án: (A) theo biểu mẫu gốc (mã nhân viên); (B) giữ mã biểu mẫu; (C) cho cấu hình.
9. **Hoạt động đã ở PENDING_APPROVAL với giảng viên không đạt quy tắc mới** (1414). Phương án: (A) cho đổi giảng viên hoặc xin ngoại lệ ở bước này; (B) rà soát và mở lại bằng tay; (C) chấp nhận.
10. **Q3 một vài buổi đã tổ chức vẫn dời cả dòng** (1416). Phương án: (A) chỉ dời phần chưa tổ chức; (B) giữ; (C) cảnh báo người lập.

## Cập nhật ngày 17/12/2026

Các ca 0405, 0707, 1017, 1024, 1402, 1407, 1415, 1417 và 1419 đã được viết lại theo hành vi mới (Decision Log, TRAINING-REMAINING-2026-12-17). Ca 1405 chờ mục 26 (APD.0009). Ca 1417 và 1419 đã chạy để ghi mã lỗi thực tế.
