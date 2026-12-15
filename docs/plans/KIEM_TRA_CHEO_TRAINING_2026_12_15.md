# Kiểm tra chéo phần Training đã lập trình (Agent 1 - BA/QA), 15/12/2026

Phạm vi: đối chiếu mã nguồn trong cây làm việc với SOP.0003 v2.0.0 và biểu mẫu. Chỉ đọc; không sửa, không build, không chạy test. DB DEV chỉ đọc (lúc kiểm, V1016 đã áp dụng).
Đường dẫn viết tắt: `T/` = `d:\edms-project\eqms-backend\src\main\java\com\eqms\service\training\`, `S/` = `...\com\eqms\service\`.
Mức: **Lỗi** (đã đọc đủ đường đi), **Nghi ngờ**, **Lệch SOP** (gồm lệch biểu mẫu), **Cần quyết**, **Đạt**.
Mọi "cách tái hiện" là suy ra từ mã, chưa chạy thử.

## A. Q1, Q3, Q4, Q5, Q6

### Q1 - tách quyền ngân hàng đề

**A-1. Lỗi - REQ-TR-030/§6, SOP 5.3.5.** Cặp BLOCK chỉ gồm `training.assessment.manage` x `approve`. `training.assessment.manage_all` một mình cũng soạn/sửa được mọi đề nên không bị chặn.
Bằng chứng: `T/TrainingAssessmentLibraryService.java` (create: `access.require(actor, MANAGE, MANAGE_ALL)`); `eqms-backend/src/main/resources/db/migration/V1016__training_owner_choices.sql`. DEV: `PS_QA_MANAGER` đang giữ `approve` + `manage_all`.
Tái hiện: người chỉ có `manage_all` + `approve` soạn đề A, duyệt đề B do chính quyền đó được soạn; lưu bộ quyền không bị từ chối. (Chốt "không tự duyệt đề của mình" theo bản ghi vẫn còn.)

**A-2. Lỗi (kẽ hở API) - §6.** Gắn thêm Permission Set vào Access Profile đang có người dùng không kiểm SoD, nên một người vẫn nhận đủ hai vế.
Bằng chứng: `S/AccessProfileService.java:404-414` (`linkPermissionSet`), ~700-735 (`updateProfileConfiguration` bước 3), ~617 (`applyManagedPermissions`), 551 (`toggleStatus` bật lại). SoD chỉ kiểm khi gán hồ sơ cho người (`requireNoBlockingSodConflict`, dòng 1082, gọi ở 377, 787, 901).
Tái hiện: hai bộ, mỗi bộ một vế; hồ sơ đã gán người dùng chứa bộ 1; cấu hình hồ sơ thêm bộ 2 -> lưu được.

**A-3. Đạt.** Bộ quyền chứa cả hai vế bị từ chối khi tạo/sửa/managed set, kể cả chưa ai giữ (`S/PermissionSetService.java:171, 236, 336, 365, 387-397`). Ghi chú: bộ cũ đã có sẵn hai vế vẫn lưu được nếu sửa mã không liên quan (DEV: `PS_REPORT_AUTHOR_DEV_TEST`). Ma trận: `manage_senior` vẫn cần `manage` (Đạt).
Ghi chú nhỏ: `regulation_ref` trong V1016 ghi 5.3.6, đúng là 5.3.5.

### Q3 - không chuyển chủ đề khi đã tổ chức hết buổi

**A-4. Đạt** với buổi trên lớp: buổi hủy bị bỏ qua; buổi hoãn/chưa tổ chức vẫn chuyển (`T/TrainingReminderScheduler.java:93-145`).

**A-5. Cần quyết - REQ-TR-044, SOP 5.3.6.** `held_on` nghĩa là "đã bắt đầu", không phải "đã xong". Buổi tự đọc được coi là đã tổ chức ngay khi **một** Trưởng bộ phận xác nhận, dù bộ phận khác chưa đọc (`T/TrainingActivityService.java` ~1833-1843, ~2365-2369).
Tái hiện: tự đọc 2 bộ phận, bộ phận 1 đọc và được xác nhận trong tháng, bộ phận 2 chưa -> sang tháng sau dòng phiếu không chuyển.

### Q4 - điều kiện giảng viên

**A-6. Lỗi - REQ-TR-003, SOP 5.1.** Giảng viên chỉ bị kiểm ở bước Notify (`T/TrainingActivityService.java` ~1678, `notifyBlockers` ~883), không kiểm khi Submit for Approval (843-859). Khi hoạt động ở PENDING_APPROVAL thì không xin được ngoại lệ (`requestException` chỉ PLANNED/NOTIFIED) và không đổi được giảng viên (`updateSession` chỉ PLANNED). Lối thoát duy nhất là mở lại nội dung, làm mất các chữ ký duyệt. Quy tắc mới chặt hơn nên sẽ gặp thường hơn.
Tái hiện: chọn giảng viên đã học nhưng không tham gia tài liệu, không là trưởng bộ phận -> Submit được -> duyệt -> Notify bị chặn.

**A-7. Cần quyết - REQ-TR-003.** "Head of Unit" được cài là `departments.department_head_id` (đúng nghĩa "Trưởng bộ phận" ở SOP 5.1), nhưng nhãn giao diện dịch "Trưởng Đơn vị" (`catalog.ts:1397, 2954`), chỗ khác nghĩa là trưởng khối (`business_units.head_of_unit_id`, không được tính). Trưởng bất kỳ bộ phận nào cũng đủ điều kiện dạy mọi chủ đề.

Ghi chú: "đã học" tính cả phiên bản cũ; hoạt động đã NOTIFIED không kiểm lại khi Start; người ký tài liệu đã có hồ sơ SIGNATORY (Đạt).

### Q5 - số lần đào tạo lại

**A-8. Lỗi - REQ-TR-051, SOP 5.3.7.** Đếm số lần FAILED của một người trên cả họ hoạt động (gốc + bổ sung), gộp mọi buổi/chủ đề.
Bằng chứng: `T/TrainingSuspensionService.java` ~75-107.
Tái hiện: hoạt động 3 buổi 3 chủ đề, một người không đạt mỗi buổi một lần (chưa đào tạo lại lần nào) -> đã vượt "2 lần" và gửi thông báo sai.

**A-9. Lỗi (nhẹ).** Trưởng bộ phận của người học tìm theo `app_users.department_id`, trong khi phần còn lại của Training khớp theo tên bộ phận (`departmentOf`). DEV: 42 người Active có tên bộ phận nhưng `department_id` rỗng, 2 người lệch -> trưởng bộ phận không được báo, không có dấu hiệu gì.

**A-10. Ghi chú.** Không có dòng Audit cho thông báo vượt hạn; không cấu hình trưởng thì không gửi và không báo. Đạt: cả hai đường ghi không đạt đều gọi (`TrainingActivityService:2226`, `TrainingExamService:241`); cấu hình 0..10 có kiểm và Audit.

### Q6 - danh sách thiếu người ma trận yêu cầu

**A-11. Lỗi (nặng) - REQ-TR-034, SOP 5.3.4.** Danh sách thiếu dựa vào `training_requirement_state`, hàm này chỉ coi phiên bản EFFECTIVE/OBSOLETED là phải học. Đào tạo nâng phiên bản (phiên bản mới đang PENDING_TRAINING), định kỳ, hằng năm còn trong 12 tháng -> người cần học bị coi là "OK" và **không** hiện. Thực tế chỉ đúng cho đào tạo lần đầu.
Bằng chứng: `T/TrainingActivityService.java` ~1193-1235 (`st.status <> 'OK'`).
Tái hiện: SOP v1 đã hiệu lực, 5 người đã học; tạo đào tạo v2, chỉ thêm 1 người -> xác nhận danh sách không hỏi lý do cho 4 người còn lại.

**A-12. Lệch SOP - REQ-TR-034.** Người có trong **một** buổi bất kỳ (hoặc là giảng viên một buổi) bị loại khỏi danh sách thiếu của **mọi** chủ đề.

**A-13. Cần quyết.** Không giới hạn theo đơn vị tổ chức/đơn vị đích (đơn vị tự đào tạo sẽ thấy người toàn nhà máy); chỉ tính tài khoản Active (người nghỉ dài hạn bị khóa không hiện).

**A-14. Lỗi (nhẹ).** Tên người thiếu trong Audit bị cắt ở 2000 ký tự (dòng 1249).

Đạt: lý do bắt buộc kiểm ở backend trước chữ ký; chỉ có một đường xác nhận; danh sách khóa sau xác nhận.

### Test
`TrainingOwnerChoicesIntegrationTest` có 6 test; chưa phủ: A-1, A-2, A-6, A-8 (nhiều chủ đề), A-11 (nâng phiên bản).

## B1. File xuất so với biểu mẫu

**B-1. Lỗi - APD.0024, REQ-TR-057/058, SOP 5.3.8.** Bản giao việc luôn in câu "Đã hoàn thiện đào tạo theo ma trận đào tạo...", kể cả khi giao việc bằng ngoại lệ (chưa học đủ) và cả khi còn DRAFT. Hồ sơ ký khẳng định điều không đúng.
Bằng chứng: câu tĩnh trong `docs/training_docs/annex-tokenized/APD.0024.docx`; `T/TrainingFormExportService.java:541-587` không đọc ngoại lệ; `T/TrainingJobAssignmentService.java:504-547`. DEV có 13 bản giao việc có ngoại lệ đã duyệt.
Tái hiện: lập bản giao việc cho người thiếu đào tạo, duyệt ngoại lệ, ký, xuất APD.0024.

**B-2. Lỗi - APD.0024 ghi chú (*), REQ-TR-058.** Biểu thức nhận diện cấp quản lý viết `\b` một gạch trong chuỗi Java, thành ký tự backspace, nên `QM`, `QP`, `Trưởng ...` không bao giờ khớp.
Bằng chứng: `T/TrainingFormExportService.java:486`.
Tái hiện: người nhận chức vụ "QM" hoặc "Trưởng ca", không là `department_head_id` -> ô Assignor ghi "Trưởng đơn vị: ..." thay vì chức danh người giao việc.

**B-3. Lỗi - APD.0117, REQ-TR-005/010.** Hoạt động đào tạo lại/bổ sung có `kind = 'RETRAINING'` nhưng hàm `kind()` không có nhánh này nên ô "Training Type" ghi "Đột xuất / Unplanned (failed assessment)" hoặc "(absent makeup)".
Bằng chứng: `T/TrainingAttendanceListService.java` (`kind`, nhánh `default`); `T/TrainingActivityService.java:2653-2657`. APD.0009 thì tích "Đào tạo lại" nên hai biểu mẫu mâu thuẫn.

**B-4. Cần quyết - APD.0009.** Người vắng học bù cũng bị tích "Đào tạo lại" (`TrainingAssessmentLibraryService.java:763`). SOP dùng "đào tạo lại" cho người không đạt.

**B-5. Lệch biểu mẫu - APD.0011, REQ-TR-027.** File xuất chỉ có chữ ký người rà soát; chữ ký người lập (`prepare_signature_id`, có lưu) không được in. `T/TrainingMatrixFormService.java:74-79`, `TrainingMatrixService.java:768-771`.
Các cột còn lại (Department, SOP No, tên, vị trí, Annual Yes/No): Đạt.

**B-6. Cần quyết - APD.0024.** Mã ở header được thay bằng mã biểu mẫu (APD.0024.02) thay vì "Mã nhân viên/ID No" như biểu mẫu (`TrainingFormExportService.java:493-513, 589-590`). Bản ghi thay đổi 2026-10-18 cho thấy có thể đã được chủ dự án chốt; cần xác nhận. Bản in giấy để ký tay không ghi "chức danh người giao việc" (dòng 578, 639): lệch nhẹ.

**B-7. Cần quyết - APD.0014, REQ-TR-062.** Ô "Trưởng phòng QA" ký được bởi bất kỳ ai có `training.record.export` (khác người lập), không buộc là TP QA (`T/TrainingApprovalService.java:54`). Trường dữ liệu: Đạt.

**B-8. Nghi ngờ lệch - APD.0009 v2.0.0, REQ-TR-049.** Lịch sử biểu mẫu yêu cầu mã đào tạo + chữ ký học viên ở chân mỗi trang. Chân trang sinh ra chỉ có Sign/Date và câu tuân thủ (`T/TrainingAssessmentForm.java:209-221`); bản sinh từ Word chỉ đóng mã QR, không có mã đào tạo đọc được trên từng trang. Kết quả/Người đánh giá/Ghi chú để trống để ghi tay: Đạt. Cần xem một bản in thật.

**B-9. Lệch nhẹ - APD.0117.** Cột "Ngày thực hiện" ghi ngày **dự kiến** khi buổi chưa tổ chức (`held_on` rỗng thì lấy `scheduled_on`). Các trường khác (mã, nội dung, bộ phận, bảng chủ đề, danh sách, kết quả, đào tạo lại, người lập, giảng viên, QA): Đạt.

**B-10. Cần quyết - APD.0011/0014/0024/0108/0117/0118.** Dòng chân trang "Document template complies with requirement of APD.xxxx ... SOP.0003" bị bỏ trong bản xuất (khối OMIT, footer rỗng); biểu mẫu gốc có. Bản ghi 2026-10-18 có ghi "no footer line". (Riêng APD.0118 gốc còn ghi nhầm mã APD.0027, nên sửa biểu mẫu.)

**B-11. Đạt - APD.0118** (Year, Request No, 2 ô loại, bảng dòng, 3 chữ ký) và **APD.0108** (bộ phận, mã-tên-phiên bản, danh sách, "Vắng mặt", khối Trưởng phòng gồm nhận xét).

**B-12. Đạt có giới hạn - FRM.0044.** Hệ thống không xuất file (quyết định 28/10); màn hình có đủ Bộ phận, Ngày, mã TRN, SOP, chủ đề, số buổi, ghi chú. Cột SOP chỉ hiện tài liệu chính khi hoạt động gồm nhiều SOP.

Cách kiểm B1: đọc mã filler, danh sách token và ảnh biểu mẫu gốc. **Chưa** xuất file thật để xem bố cục, ngắt trang, phông.

## B2. Audit Trail (mục 4.2)

**B-13. Đạt (theo tên sự kiện và lấy mẫu mã).** Ma trận (tạo, lưu, trình, rà soát/hiệu lực, từ chối, thay thế có giá trị cũ/mới), đánh giá tác động, phiếu yêu cầu (tạo đến ký dòng, dời tháng tay và tự động), hoạt động/buổi (đổi, hoãn, hủy, bổ sung), danh sách, tài liệu/bài thi, điểm danh, kết quả, tạm ngừng, gửi QA/hoàn thành, tự đọc, giao việc, chữ ký mẫu, xuất/tải hồ sơ, chuyển vị trí.

**B-14. Lệch nhẹ - quy tắc ghi giá trị cũ/mới.** `TRAINING_ASSESSMENT_RECORDED` không ghi kết quả trước đó khi chấm lần sau (chỉ có số lần) (`TrainingActivityService.java:2228-2230`).

**B-15. Cần quyết.** Lần bị chặn do quy tắc tách quyền không ghi Audit (mục 4.2 đề xuất, SOP không nêu). Thông báo vượt số lần đào tạo lại cũng không ghi.

Chưa kiểm: đối chiếu từng lệnh ghi DB với dòng Audit, và nội dung cũ/mới của mọi sự kiện.

## B3. Thông báo N-01..N-22

| ID | Kết quả | Ghi chú |
|---|---|---|
| N-01, N-02 | Đạt | IMPACT_ASSESSMENT_REQUIRED/OVERDUE, MATRIX_REVIEW_DUE, JOB_DESCRIPTION_CHANGED |
| N-03 | Lệch nhẹ | Có REQUIREMENT_DUE trong 30 ngày trước hạn; **quá hạn thì ngừng nhắc** (`TrainingReminderScheduler.java:384-385`) |
| N-04..N-07 | Đạt | N-05 gửi tay từ chức năng gửi bản sao |
| N-08 | Cần quyết | Không thấy thông báo riêng cho chuẩn bị thiết bị buổi thực hành (SOP 5.3.6); chỉ có thông báo phòng |
| N-09..N-12 | Đạt | |
| N-13 | Cần quyết | Quá 10 ngày chỉ báo Kiểm soát tài liệu, không báo đơn vị tổ chức/Trưởng đơn vị; không nhắc trước hạn riêng |
| N-14 | Đạt | |
| N-15 | Đạt | Người học và người quản giao việc của bộ phận; không báo giảng viên (đề xuất của tôi) |
| N-16, N-17 | Đạt | |
| N-18 | Một phần | Có chờ ký/đã nhận; không thấy báo "đủ điều kiện giao việc" |
| N-19 | Cần quyết | `TrainingSpecimenService` không gửi thông báo nào khi chữ ký mẫu chờ xác nhận |
| N-20, N-21 | Đạt | |
| N-22 | Cần quyết | Chỉ tự phát hiện khi tài khoản bị tạm ngưng rồi mở lại (`TrainingPersonnelEventService.java:129-144`); vắng dài mà không khóa tài khoản thì phải mở rà soát tay |

"Đạt" ở bảng này nghĩa là có sự kiện và nơi gửi; **chưa** đọc hết người nhận, điều kiện lặp và thời hạn của từng sự kiện, chưa thử gửi.

## Đề nghị thứ tự sửa
1. A-11, B-1 (sai hồ sơ/kiểm soát chính).
2. A-8, B-2, B-3, A-6.
3. A-1, A-2, A-9, A-14, B-5.
4. Các mục "Cần quyết": A-5, A-7, A-13, B-4, B-6, B-7, B-10, B-15, N-08/13/19/22.

---

## Vòng 2 - kiểm lại phần đã sửa (15/12/2026)

Chỉ đọc mã và DB DEV; không build, không chạy test. Đường dẫn: `S/` = `eqms-backend/src/main/java/com/eqms/service/`, `T/` = `S/training/`.

### Kết luận: A-2 CHƯA ĐẠT (2 đường còn hở); các mục khác đạt.

**(a) A-2 - Chưa đạt**

1. **Lỗi - bật lại hồ sơ qua `PUT /security/access-profiles/{id}` không kiểm.** `S/AccessProfileService.java` `updateProfile` (~468-472, `role.setActive(req.active())`), gọi từ `controller/SecurityAccessProfileController.java:85-87`. Chỉ có `toggleStatus` và `updateProfileConfiguration` được thêm kiểm. Sửa: gọi `requireHoldersWithoutNewConflict(id, getProfilePermissionCodes(id))` khi `!role.isActive() && req.active()`.
2. **Lỗi (suy từ ngữ nghĩa JPA, chưa chạy thử) - một lần lưu cấu hình thêm HAI vế thì lọt.** Liên kết vừa `save` trong cùng giao dịch có `permissionSet == null` (entity `AccessProfilePermissionSet`: quan hệ `insertable=false`, `save` với khóa ghép là `merge`). Lần kiểm sau gọi `getEffectivePermissionCodes`, hàm này bỏ qua liên kết có `ps == null`, nên không thấy bộ vừa thêm. `getItems()` của managed set đã nạp trước khi ghi lại cũng có thể cũ. Cả lớp là `@Transactional` (dòng 30).
   Tái hiện: hồ sơ đã có người giữ; `PUT` cấu hình thêm cùng lúc bộ chung A (`assessment.manage`) và B (`assessment.approve`), hoặc quyền trực tiếp `manage` + bộ chung B -> được lưu.
   Sửa gọn: trong `requireHoldersWithoutNewConflict` (~422-438) lấy `after = held + getProfilePermissionCodes(profileId) + gained` (hàm này đọc theo ID), `already` vẫn tính trên `held`. Thêm test hai bộ trong một lần lưu (test hiện tại chỉ có một bộ, dữ liệu dựng bằng JDBC nên không chạm lỗi này).
3. Đạt: gắn một bộ, `toggleStatus`, bật lại trong cấu hình, sao chép hồ sơ (chưa có người), tạo hồ sơ đầy đủ/thuật sĩ (`requireNoBlockingSodConflict` theo ID), gán từng người và nhiều người, tạo người dùng mới (`requireNoBlockingSodCombination`), sửa/bật lại Permission Set.
4. Còn lại (nhẹ, cần biết): người giữ hồ sơ không Active (Suspended/Pending/Inactive) bị bỏ qua và khi phục hồi tài khoản không kiểm lại (`UserManagementService.reinstateUser` ~885). Liên kết bộ đang Inactive vẫn bị tính (có thể chặn thừa). Lưu cấu hình vừa chuyển quyền từ bộ chung sang quyền trực tiếp có thể bị chặn thừa vì quyền trực tiếp kiểm trước khi gỡ bộ chung.

**(b) A-11 - Đạt**, kèm lưu ý
- Nhiều SOP: hoạt động lập tay, mỗi SOP là một chủ đề -> kiểm đủ. Hoạt động sinh từ tài liệu chỉ có chủ đề là tài liệu chính (`T/TrainingDocumentIntegrationService.java:450-455`); biểu mẫu "đọc kèm" trong `training_activity_documents` không được kiểm (chấp nhận được, nên biết).
- Buổi không có số tài liệu: khớp theo tên chủ đề, chạy đúng. Giới hạn: chủ đề gõ tay không khớp được dòng ma trận dạng tài liệu.
- PERIODIC: liệt kê mọi người mà ma trận **của mọi bộ phận** yêu cầu, không giới hạn theo bộ phận/đơn vị của phiếu (`T/TrainingActivityService.java` ~1200-1238). Phiếu của một bộ phận sẽ luôn hiện người bộ phận khác và bắt ghi lý do. Thuộc A-13, nên quyết sớm vì sửa này làm nó xảy ra thường xuyên.
- Nhỏ: người đã làm giảng viên phiên bản đó (hồ sơ TRAINER) vẫn bị liệt kê là thiếu.
- A-12: Đạt (loại theo chủ đề). A-14: Đạt.

**(c) A-6 - Đạt**
- EXTERNAL không bị kẹt: không đi đường Submit (`T/TrainingActivityService.java:739-744`, `submitForApprovalInner` chặn `isExternal`); giảng viên ngoài (`trainer_user_id` null) luôn đạt.
- Ngoại lệ đã duyệt: `cleared` trả true (`T/TrainingTrainerService.java`, `cleared`); PLANNED xin được ngoại lệ; đổi giảng viên bị chặn khi còn ngoại lệ (~3029-3032).
- Còn lại: hoạt động **đã** ở PENDING_APPROVAL trước khi lên bản (DEV: 26) nếu giảng viên không đạt quy tắc mới thì vẫn chỉ còn cách mở lại nội dung. Nên rà trước khi triển khai.

**(d) B-5 - Đạt.** `{{SIGNATURE:MATRIX}}` trong `APD.0011.docx` là đoạn văn ở thân trang, không nằm trong bảng, không cố định chiều cao, nên chứa được 2 khối trở lên; `versionRow` là `select *` nên có `prepareSignatureId`. Chưa xuất file thật để xem bố cục.

**Các sửa khác:** A-8 Đạt (buổi không có chủ đề chỉ đếm trong chính buổi đó). A-9 Đạt. B-2 Đạt. B-3 Đạt. B-14 Đạt (bài checklist chia phần: "lần trước" có thể là phần khác).
