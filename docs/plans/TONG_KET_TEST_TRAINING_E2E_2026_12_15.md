# Tổng kết test toàn bộ module Training Management (15/12/2026)

Môi trường: bản sao DB `eqms_training_e2e`, backend :5100, giao diện :3112. DEV (:3000/:5000, `eqms-database`) không bị đụng tới.
Bộ test case: `docs/plans/TEST_CASES_TRAINING_E2E_2026_12_15.md` (273 TC, Agent A).
Kết quả chi tiết và ảnh (135 ảnh): `eqms-backend/docs/validation/evidence/training_e2e_2026_12_15/` (`RESULTS.md`, `RESULTS_C1.md`, `RESULTS_C2.md`, thư mục `shots`).
Đây là kết quả thử nghiệm trên bản sao DEV, không phải phê duyệt GMP.

## 1. Kết quả theo nhóm (số ca xấp xỉ, PASS gồm cả "PASS một phần")

| Nhóm | Nội dung | Kết quả chính |
|---|---|---|
| 00–01 | Chuẩn bị, thiết lập | Phần lớn PASS; 0111–0128 đã chạy gần hết; 0128 chưa chạy |
| 02 | Tài liệu / Compliance | **Chưa chạy** (cần SOP Effective qua Document Control, bản sao không có MinIO) |
| 03 | Vòng đời | Phần lớn PASS; 0306, 0325, 0342, 0343, 0349 BLOCKED |
| 04 | Tự đọc | PASS; 0410–0412 BLOCKED (không giả được ngày quá khứ) |
| 05 | Giấy | **BLOCKED** (cần MinIO) |
| 06 | Đánh giá / bổ sung / đào tạo lại | PASS các ca chính; 0602, 0614–0616 BLOCKED; 0609, 0617–0619, 0622 chưa chạy |
| 07 | Giao việc / chữ ký mẫu / hồ sơ | PASS các ca chính; 0707 FAIL (xem Q-C2-3); 0710, 0711, 0715, 0716 BLOCKED |
| 08 | Question bank | PASS ca SoD; Tests Library BLOCKED (MinIO); 0803, 0805–0807 chưa chạy |
| 09 | Phân quyền / SoD | PASS các ca chính; 0911 chưa chạy |
| 10 | Biên / đồng thời | PASS 1001–1003, 1005–1008, 1010; 1009 PARTIAL; 1012–1014 chưa chạy |
| 11 | Xuất file | 1110, 1114 PASS; còn lại BLOCKED (TRAINING_FILE_UNAVAILABLE, không có MinIO) |
| 12 | Thông báo | PASS 1202, 1203, 1209, 1211–1213; PASS một phần 1204, 1215; 1205–1208, 1210, 1216 BLOCKED (không đổi được ngày) |
| 13 | E-sign / audit / ngôn ngữ | 9/12 PASS; 1305 FAIL (đã sửa, xem mục 2) |
| 14 | Đã biết là chưa xử lý | 5 ca xác nhận hành vi hiện tại; 3 ca lỗi thời; 8 BLOCKED; 4 SKIP |

Quan trọng: nhiều ca chỉ PASS bằng API hoặc DB, chưa bấm trên giao diện. Từng ca ghi rõ ở cột Ghi chú của file kết quả.
Chưa chạy hoặc bị chặn gồm khoảng một phần ba bộ 273 ca. Lý do chính: không có MinIO/OnlyOffice trên bản sao, và không đổi được ngày để thử các nhắc theo thời gian.

## 2. Lỗi tìm thấy

| Mã | Mức | Nội dung | Tình trạng |
|---|---|---|---|
| DEF-05 | Nhẹ | Audit "Correct Attendance" ghi "(was NONE)" thay vì trạng thái điểm danh cũ | **Đã sửa** (`TrainingActivityService`, hàm `attendanceCorrectionComment`), test `TrainingAttendanceCorrectionCommentTest` đỏ→xanh, xác nhận trên dữ liệu thật (TRN/QA/26-2081) |
| DEF-C1-01 | Nhẹ–Trung bình | Audit Training còn dòng rỗng cả hai phía và dòng cũ = mới | **Đã sửa** (`TrainingStore.realChanges`), test `TrainingAuditChangesTest` đỏ→xanh, xác nhận trên dữ liệu thật (TC-1305). Còn nhiễu nhỏ: xem mục 3 |
| DEF-01 | — | Tên Work Position 150 ký tự | **Rút lại**: backend đã từ chối > 120 ký tự |
| DEF-02 | Nhẹ | Ô số Training Properties tự ép giá trị (11→10, -1→0, -5→1) | Chờ quyết (mục 3) |
| DEF-03 | Trung bình | Mọi lỗi 404/409/403 dùng chung mã `RESOURCE_NOT_FOUND`; mã nghiệp vụ thật nằm trong nội dung thông báo | **Chưa sửa**, nằm ở `GlobalExceptionHandler` (đổi toàn hệ thống), chờ quyết |
| DEF-04 | Nhẹ | Sau khi 2 người duyệt xong, hoạt động vẫn ở PENDING_APPROVAL cho tới khi Notify | Chờ quyết |
| DEF-06 | Nhẹ | `training_notification_log` ghi EMAIL "SENT" nghĩa là đã xếp hàng; tiến độ thư mời đếm theo nhật ký này | Chờ quyết |
| DEF-C1-02 | Nhẹ | Trang chi tiết audit lặp tên đối tượng; cột Action gộp thành "Create"/"Update" | Chưa sửa (nghi `AuditTrailService` thiếu nhãn TRAINING_*) |

Kiểm tra sau khi sửa: bộ test liên quan Training (Training*, Notification, PermissionSet, AccessProfile, Sod) chạy trong bản sao: **840 test, 0 lỗi, 0 sự cố, 7 bỏ qua**.
GitNexus báo CRITICAL cho `auditActivity` (67 nơi gọi trực tiếp) vì trùng tên; bản sửa chỉ bỏ dòng nhiễu trong chi tiết audit.
Thay đổi trong repo (chưa commit): `TrainingActivityService.java`, `TrainingStore.java`, hai file test mới.

## 3. Cần bạn quyết (tick chọn)

**Lỗi / hành vi**
1. DEF-03, mã lỗi chung: [ ] Sửa `GlobalExceptionHandler` để trả đúng mã máy (cần rà các màn hình đang đọc mã trong nội dung)  [ ] Giữ nguyên, ghi vào tài liệu
2. DEF-04, sau khi 2 người duyệt xong: [ ] Giữ PENDING_APPROVAL, sửa test case  [ ] Thêm nhãn "Đã duyệt, sẵn sàng thông báo"  [ ] Chuyển sang PLANNED kèm cờ đã duyệt
3. DEF-02, ô số Training Properties: [ ] Giữ tự ép khoảng  [ ] Hiện thông báo khi bị ép  [ ] Bỏ ép, báo lỗi khi lưu
4. DEF-06, "SENT" của e-mail: [ ] Đổi chữ thành "đã xếp hàng"  [ ] Tiến độ đọc trạng thái outbox  [ ] Giữ nguyên
5. Đổi Training Properties có bắt ký điện tử không (0102): [ ] Giữ hộp xác nhận  [ ] Bắt ký
6. Audit còn dòng "Not specified → X" ở Session Updated / Attendance Corrected: [ ] Bỏ các dòng định danh này  [ ] Giữ để đủ ngữ cảnh
7. Chấm lần 2 cùng kết quả: bản ghi audit nay chỉ nêu Status Failed, không nêu lại điểm (vì giống lần trước, điểm vẫn có trong phần mô tả): [ ] Chấp nhận  [ ] Luôn ghi điểm và kết quả của từng lần
8. PUT session thiếu `scheduledOn` làm xóa ngày: [ ] Giữ giá trị cũ  [ ] Từ chối  [ ] Giữ nguyên
9. Ngày thuần trong audit hiện kèm giờ ("15/12/2026 07:00:00"): [ ] Chỉ hiện dd/MM/yyyy  [ ] Giữ
10. Thêm người trùng (1003): [ ] Đổi mã thành `TRAINING_PARTICIPANT_DUPLICATE`  [ ] Giữ
11. Session ngày quá khứ (1004): [ ] Cho phép (ghi bổ sung), sửa test case  [ ] Chặn ngày trước hôm nay  [ ] Chỉ cảnh báo
12. Người Suspended / nghỉ dài hạn (Q-C2-2): hiện không tự thành Absent, chặn Finish tới khi bấm Cannot Read, vẫn ghi ATTENDED được: [ ] Tự đặt Absent khi thêm người Suspended  [ ] Chặn ghi ATTENDED  [ ] Giữ nguyên
13. Nhân viên từ chối nhận việc (0707, Q-C2-3): [ ] Thêm "Từ chối" kèm lý do (về Draft)  [ ] Người nhận được Hủy  [ ] Giữ nguyên, sửa test case
14. Rà soát chuyển bộ phận khi tài khoản chưa đổi bộ phận (Q-C2-4) bị NOT_ELIGIBLE: [ ] Sửa phạm vi theo bộ phận mới  [ ] Giữ, ghi hướng dẫn
15. Gửi bản sao yêu cầu cho bộ phận không có Trưởng (Q-C2-5): [ ] Giữ chặn (TRAINING_COPY_NO_HEAD), sửa test case  [ ] Cho gửi kèm cảnh báo
16. Nhắc chạy tay (run-reminders) không dùng khóa như lịch 06:30: [ ] Đưa vào cùng khóa  [ ] Giữ
17. E-mail/thông báo Training cho người dùng ngôn ngữ vi chỉ Việt hóa khung, câu chính vẫn tiếng Anh: [ ] Giữ như quyết định 26/11  [ ] Dịch từng sự kiện Training  [ ] Chỉ dịch sự kiện người học phải làm
18. Chữ ký điện tử không lưu lý do gõ tay ở cột reason (chỉ chuỗi cố định): [ ] Lưu lý do gõ tay  [ ] Giữ (lý do nằm ở audit)

**Môi trường để chạy nốt các ca BLOCKED**
19. Không có MinIO nên 0306, 0342, 0602, 0614–0616, 0710, 0711, 0801–0812, nhóm 05 và nhóm 11 không chạy được: [ ] Cho bật MinIO riêng (bucket test) cho :5100  [ ] Chấp nhận BLOCKED, thử trên TEST sau
20. Nhóm 02 cần SOP Effective: [ ] Cấp bản ghi tài liệu Effective trong DB bản sao  [ ] Dựng qua Document Control (cần MinIO)
21. Các nhắc theo thời gian (1205–1208, 1210, 1216) và buổi quá khứ (0343, 0349, 0410–0412): [ ] Cho chỉnh ngày trong bản sao bằng SQL để thử  [ ] Chấp nhận BLOCKED
22. Ca 0124 (d) và 0112 (a, b): [ ] Nạp hồ sơ GMP cho một Trưởng bộ phận / tạm bỏ Trưởng một bộ phận trên bản sao  [ ] Bỏ các ca này

**Test case lỗi thời cần sửa** (không phải lỗi phần mềm): 1417 (409 thay vì 403), 1419 (thêm session/người sau confirm vẫn được), 1420 (Repeat đã có), 0318/0329/0340 (mã lỗi thật khác), luồng Finish → QA Confirmation → Completed (không có bước Close), route thật `/training-management/training-programme/...`. Tick: [ ] Cập nhật bộ test case theo hành vi hiện tại  [ ] Giữ và coi là hồi quy

## 4. Dữ liệu và cấu hình đã đổi trên bản sao (không ảnh hưởng DEV)
- Cấp 3 quyền `training.quality_manager`, `training.trainer.qualified`, `training.attendance.receive` vào set "Report Author and Administrator (DEV test)" bằng SQL trực tiếp.
- Mật khẩu tạm của tài khoản test chỉ có trên bản sao; máy chủ thư của bản sao trỏ `localhost`, địa chỉ công khai `http://localhost:3112`.
- Dữ liệu thử còn lại: các hoạt động TRN/QA/26-20xx…26-213x, hồ sơ truy cập "C2 Test Senior and Job Assignment", `uat31.s2.qc.fail1` đang Suspended.
- Bản sao DB và hai tiến trình thử (backend :5100, Vite :3112) vẫn đang chạy; xóa DB `eqms_training_e2e` khi không cần nữa.

## 5. Điểm trung thực cần nhớ
- Chưa có bên thứ ba rà soát; đây không phải phê duyệt GMP.
- Ca chỉ PASS qua API/DB chưa chứng minh giao diện đúng.
- Các mục B-6, B-7, B-10, B-15, N-03/08/13/19/22, B-8 (in APD.0009) vẫn chưa xử lý như ghi ở hướng dẫn đối chiếu.

## 6. Bổ sung sau khi có MinIO tạm: tester C3 (2026-12-15)
Chi tiết: `eqms-backend/docs/validation/evidence/training_e2e_2026_12_15/RESULTS_C3.md` (file xuất trong `c3files/`, ảnh trong `shots/`). Số đếm dưới đây là của C3, xấp xỉ, chưa có người kiểm lại.

| Kết quả | Số ca | Ghi chú |
|---|---|---|
| PASS | khoảng 46 | nhiều ca chỉ kiểm bằng API/DB; có ảnh cho 0801, 0802, 0812, 0504, 0505, 0506, 0509, 0602, 0614, 0616, 0710 |
| FAIL | 2 | 1106 (đã sửa); 1405 (lệch tài liệu: mẫu APD.0009 còn câu tuân thủ trái với B-10) |
| BLOCKED | 4 | 0810, 0811 (thi trực tuyến không còn nguồn câu hỏi); 0306, 0203 (xuất bản không chạy) |
| PARTIAL | 4 | 0616, 0209, 0342, 1012 |
| Chưa chạy | khoảng 19 | 0618, 0609, 0622, 0128, 0202, 0207, 0208, 0210, 1013, 1014, 1103, 1107, 1112, 1115-1117, 1202, 1403 (hết thời gian, hoặc cần đổi đồng hồ) |

Nhóm 05 (giấy): 9/9 PASS. Nhóm 11: C3 đã mở từng file DOCX/PDF để đọc nội dung. Nhóm 02 chạy qua Document Control thật trên bản sao (SOP.10617), trừ bước xuất bản.

### Lỗi C3 đã sửa (chưa commit; test đỏ rồi xanh)
1. APD.0011 thiếu chữ ký người duyệt: `TrainingApprovalService.assignments` thêm cột `signature_id`. Test `TrainingApprovalSignatureColumnTest`. GitNexus: CRITICAL (4 nơi gọi trực tiếp, 57 quy trình); thay đổi chỉ thêm một cột, cần người xem lại.
2. PDF gói giấy in ngày dạng ISO: `TrainingPaperService.dateOf` dùng `DateTimeFormatUtils`. Test `TrainingPaperPrintDateTest`. GitNexus: LOW.

### Câu hỏi mới cho chủ dự án (tick-box và khuyến nghị trong RESULTS_C3.md)
23. APD.0011 in cả chữ ký TỪ CHỐI của vòng trước: [ ] chỉ in chữ ký của phiên bản hiện hành (khuyến nghị) [ ] in tất cả
24. Bảng kiểm theo phần: trượt Phần A, đạt Phần B vẫn được coi đạt: [ ] thi lại phải cùng phần (khuyến nghị) [ ] giữ nguyên
25. Thi trực tuyến: mã còn nhưng không cấp nào điền câu hỏi: [ ] gỡ (khuyến nghị) [ ] giữ
26. Ngoại lệ trainer cho SOP mới có lặp lại cho đợt bổ sung không: [ ] kế thừa (khuyến nghị) [ ] lập lại
27. Mẫu xuất bản trỏ vào bucket `eqms-gmp-revisions`, không tạo được theo quy tắc: [ ] bucket thử riêng `e2e-...` (khuyến nghị) [ ] bỏ qua
28. Ca 0710/0711 đã cũ: [ ] cập nhật test case
29. Lỗi chính tả mẫu APD.0009 ("requirement o", "verison"): [ ] sửa mẫu
30. APD.0009 còn câu tuân thủ trái với B-10: [ ] sửa mẫu
31. Hai chủ đề cùng tên "Đào tạo lại" trong bổ sung: [ ] quyết cách xử lý

### Thay đổi thêm trên bản sao (không đụng DEV)
- Cấu hình OnlyOffice trong DB bản sao; backend :5100 chạy bằng file khởi động riêng.
- Hồ sơ và bộ quyền SoD tạo thêm (C3 SoD..., C3-...); `trainee.test2` còn quyền `training.assessment.manage`; quy tắc SoD Manage-Approve đã tắt rồi bật lại.
- Thư viện bài kiểm TAS-0064, TAS-0065; mẫu chữ ký của trainee.test1 và uat31.head.qa.
- SOP.10617 (READY_FOR_PUBLISHING, công việc xuất bản FAILED), hoạt động TRN/QA/26-2133..2143a, hai hoạt động PLANNED còn thừa "0616", ma trận TM-QA v7 rồi v8, ngoại lệ trainer đã duyệt.
- File trong bucket tạm `e2e-records` (MinIO cổng 19000); trigger bảo vệ file mẫu tắt rồi bật lại lúc đổi đường dẫn.
