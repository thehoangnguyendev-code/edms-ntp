# Hướng dẫn đối chiếu phân hệ Training theo SOP.0003 (15/12/2026)

Dành cho chủ dự án. Mỗi mục gồm: SOP nói gì, hệ thống xử lý thế nào, vào đâu để xem, thao tác ra sao, kết quả đúng trông như thế nào.
Tài liệu này không phải phê duyệt GMP.

**Cách đọc trạng thái.** "Đã test tự động" nghĩa là có bài test chạy trên cơ sở dữ liệu thử, không phải DEV. **Chưa có mục nào được bấm thử trên màn hình.** Ở cột Thao tác, các bước là cách dự kiến dùng; nếu màn hình khác mô tả, xin báo lại.
Tên menu viết theo màn hình (tiếng Anh), kèm tên tiếng Việt trong danh mục dịch của hệ thống ở lần đầu.
Căn cứ SOP lấy từ bản yêu cầu chi tiết `KE_HOACH_TRAINING_YEU_CAU_CHI_TIET_2026_12_15.md` (Agent 1 đọc SOP.0003 v2.0.0). Chỗ SOP không quy định thì ghi rõ.

## Mục lục

| Mục | Nội dung | SOP | Trạng thái |
|---|---|---|---|
| Q1 | Chặn gán đồng thời quyền soạn đề và quyền duyệt đề | 5.3.5 (không quy định cách chặn) | Đã test tự động |
| Q2 | Tài khoản DEV giữ cả hai quyền | không quy định | Không đổi, chủ dự án chốt |
| Q3 | Chủ đề không tự chuyển tháng nếu đã tổ chức đủ trong tháng | 5.3.6 | Đã test tự động |
| Q4 | Điều kiện giảng viên | 5.1 | Đã test tự động |
| Q5 | Số lần đào tạo lại khi không đạt | không quy định | Đã test tự động |
| Q6 | Danh sách thiếu người so với ma trận | 5.3.4 | Đã test tự động |
| Q7 | Bản giao việc APD.0024 theo ngoại lệ | 5.3.8 | Đã test tự động, đã đối chiếu |
| Q8 | Quyền quản lý toàn bộ đề | không quy định | Không đổi |
| Q9 | Danh sách người còn thiếu: QA toàn nhà máy, bộ phận khác chỉ người của mình | 5.3.4 | Đã test tự động, đã đối chiếu (còn một điểm mở) |
| Q10 | Buổi tự đọc chỉ tính là đã tổ chức khi mọi người đã xác nhận | 5.3.6, 5.3.7 | Đã test tự động, đã đối chiếu (còn hai điểm mở) |
| Q11 | Phiếu APD.0009 và APD.0117: "Đào tạo lại" chỉ cho người không đạt, người vắng là "Đào tạo bù" | 5.3.7 | Đã test tự động |
| Q12 | APD.0117: cột Ngày thực hiện để trống khi buổi chưa tổ chức | 5.3.4 | Đã test tự động |
| F1 | Hồ sơ truy cập không được cho người giữ cả hai quyền xung đột | 5.3 | Đã test tự động |
| F2 | Kiểm tra giảng viên ngay khi gửi duyệt hoạt động | 5.1 | Đã test tự động |
| F3 | Đếm số lần đào tạo lại theo từng chủ đề; tìm Trưởng bộ phận theo bộ phận ghi trên tài khoản | không quy định | Đã test tự động, đã sửa cả buổi nhiều chủ đề |
| F4 | Danh sách thiếu người tính cho phiên bản mới và đào tạo định kỳ | 5.3.4 | Đã test tự động |
| F5 | APD.0024: nhận ra chức danh QM, QP, Trưởng... | 5.3.8 | Đã test tự động |
| F6 | APD.0117: đào tạo lại không còn in là "Đột xuất" | 5.3.7 | Đã test tự động |
| F7 | APD.0011: có chữ ký người lập | 5.3.1 | Đã test tự động |
| F8 | Audit Trail của lần đánh giá thứ hai ghi cả kết quả cũ | không quy định | Đã chạy cùng bộ test, không có test riêng |
| V1 | Nội dung hằng năm thứ tư "Xu hướng lỗi" | 5.3.2 | Đã test tự động |
| V2 | Giảng viên của phiên bản tài liệu đầu tiên | 5.3.6 | Đã test tự động |
| V3 | Người tham gia: người không có tên trong danh sách bộ phận là giảng viên của buổi | 5.3.6 | Đã test tự động |
| V4 | Đổi mô tả vị trí công việc thì báo Trưởng bộ phận | 5.3.1 | Đã test tự động |

Sau mục lục là từng mục. Ba lối vào dùng nhiều lần:

- **Hoạt động đào tạo:** menu Training Management (Quản lý Đào tạo) > Training Programme (Chương trình Đào tạo) > Training Activities (Hoạt động Đào tạo), mở một hoạt động. Các tab: General Information, Participants (Người tham gia), Training Materials, Assessment, Signatures, Audit Trail. Quyền: `training.activity.view` để xem; `training.activity.organize` để tổ chức; `training.activity.conduct` để tiến hành.
- **Thuộc tính đào tạo:** menu System Administration (Quản trị Hệ thống) > Training Administration (Quản trị Đào tạo) > Training Properties (Thuộc tính Đào tạo). Quyền: `training.admin.properties.view` hoặc `training.settings.view`.
- **Phân tách nhiệm vụ:** menu Security & Authorization (Bảo mật và Phân quyền) > Advanced > Segregation of Duties (Phân tách Nhiệm vụ), quyền `security.sod.view`.

---

## Q1. Chặn gán đồng thời quyền soạn đề và quyền duyệt đề

**SOP:** 5.3.5 nói bài kiểm tra theo APD.0009 do Trưởng bộ phận liên quan và Trưởng phòng QA rà soát và phê duyệt. SOP không quy định phần mềm phải chặn cách gán quyền thế nào; cách chặn là chủ dự án chốt (chọn phương án A ngày 15/12).

**Xử lý:** thêm quy tắc chặn cứng cặp `training.assessment.manage` (soạn đề) với `training.assessment.approve` (duyệt đề). Một bộ quyền chứa cả hai không lưu được; một hồ sơ truy cập hay một người sẽ có cả hai cũng bị từ chối. Giữ nguyên hai quyết định cũ: yêu cầu đào tạo lập/duyệt không bị khóa (13/12); ghi kết quả và duyệt kết quả chỉ cảnh báo (09/12). Quy tắc có thể tắt bởi quản trị viên, có chữ ký điện tử và ghi Audit Trail.

**Truy cập:** Security & Authorization > Advanced > Segregation of Duties (xem quy tắc, quyền `security.sod.view`); Security & Authorization > Advanced > Shared Permission Sets (Bộ quyền Dùng chung, quyền `security.permission_sets.view`) để thử tạo bộ quyền. Chỉ tài khoản quản trị phân quyền được gán quyền.

**Thao tác:**
1. Mở Segregation of Duties, tìm dòng `training.assessment.manage` với `training.assessment.approve`, mức BLOCK.
2. Mở Shared Permission Sets, tạo bộ quyền mới, chọn cả hai quyền, lưu.
3. Quan sát thông báo từ chối.

**Kết quả mong đợi:** có dòng quy tắc mức BLOCK; lưu bộ quyền bị từ chối với thông báo có chữ "Segregation of Duties". Cặp `training.requirement.prepare` với `training.requirement.approve` không có quy tắc; cặp `training.assessment.record` với `training.assessment.approve` mức WARN.

**Trạng thái:** đã test tự động (`TrainingOwnerChoicesIntegrationTest`); chưa bấm thử trên màn hình. Giới hạn: tài khoản không ở trạng thái Active không bị kiểm khi hồ sơ đổi, cũng không kiểm lại khi kích hoạt lại.

## Q2. Tài khoản DEV giữ cả hai quyền

**SOP:** không quy định (là việc cấu hình phần mềm).

**Xử lý:** chủ dự án chốt giữ nguyên quyền của `admin` để test. Không gỡ quyền của tài khoản nào.

**Truy cập / Thao tác:** không có thao tác.

**Kết quả mong đợi:** các tài khoản thử vẫn đăng nhập và thao tác như trước.

**Trạng thái:** không thay đổi, không có test.

## Q3. Chủ đề không tự chuyển sang tháng sau nếu đã tổ chức đủ trong tháng

**SOP:** 5.3.6: đào tạo không hoàn thành trong tháng đã đăng ký thì bắt buộc dời sang tháng ngay sau.

**Xử lý:** một dòng của Yêu cầu đào tạo chỉ bị chuyển tháng khi chưa có buổi nào, hoặc có buổi chưa tổ chức trong tháng. Nếu mọi buổi đều đã tổ chức trước hết tháng đăng ký thì không chuyển, dù QA chưa xác nhận. (Giới hạn: nếu chỉ một vài buổi đã tổ chức trong tháng thì dòng vẫn bị chuyển.)

**Truy cập:** Training Management > Training Programme > Training Requirements (Yêu cầu Đào tạo), quyền `training.requirement.view`; mở một yêu cầu, xem cột tháng dự kiến của từng dòng.

**Thao tác:**
1. Chọn một yêu cầu có dòng đã tổ chức đủ buổi trong tháng và một dòng chưa tổ chức.
2. Sau lần hệ thống kiểm tra đầu tháng sau (chạy theo lịch của hệ thống, không có nút bấm), xem lại tháng dự kiến của hai dòng.

**Kết quả mong đợi:** dòng đã tổ chức đủ giữ nguyên tháng; dòng chưa tổ chức sang tháng kế, ghi tháng gốc.

**Trạng thái:** đã test tự động (`TrainingOwnerChoicesIntegrationTest`); chưa bấm thử trên màn hình.

## Q4. Điều kiện giảng viên

**SOP:** 5.1: giảng viên phải đã được đào tạo GMP, đào tạo đủ chuyên môn, và là người soạn/rà soát/phê duyệt tài liệu, hoặc Trưởng bộ phận (giám sát viên) đã được đào tạo SOP đó.

**Xử lý:** giảng viên phải đã được đào tạo GMP, đã học nội dung đó, **và** (có tham gia tài liệu, hoặc là Trưởng bộ phận, hoặc giữ quyền `training.trainer.qualified`). Ngoại lệ có người duyệt vẫn cho buổi diễn ra.

**Truy cập:** Training Activities > mở hoạt động > tab General Information, phần buổi đào tạo (chọn giảng viên). Quyền cấp tư cách giảng viên: `training.trainer.qualified` (do quản trị phân quyền gán).

**Thao tác:**
1. Thêm hoặc sửa một buổi, chọn một người chưa học nội dung đó làm giảng viên.
2. Gửi thông báo cho người tham gia hoặc gửi duyệt hoạt động.
3. Thử lại với người đủ điều kiện, và với một ngoại lệ đã duyệt.

**Kết quả mong đợi:** người không đủ điều kiện bị từ chối với lý do; người đủ điều kiện và trường hợp ngoại lệ đã duyệt thì qua.

**Trạng thái:** đã test tự động (`TrainingTrainerServiceTest`); chưa bấm thử trên màn hình.

## Q5. Số lần đào tạo lại khi không đạt

**SOP:** không quy định số lần đào tạo lại (5.3.7 chỉ nói không đạt thì phải đào tạo lại). Chủ dự án chốt phương án A.

**Xử lý:** thêm cấu hình `retraining_limit` (0 đến 10, mặc định 2). Khi một người không đạt nhiều lần hơn số này, trong một đợt đào tạo, hệ thống báo Trưởng bộ phận của người đó và Trưởng bộ phận QA; không chặn.

**Truy cập:** System Administration > Training Administration > Training Properties, tab "Assessment", ô "Retrainings before the head is told" (Số lần đào tạo lại trước khi báo Trưởng bộ phận). Quyền xem: `training.admin.properties.view` hoặc `training.settings.view`.

**Thao tác:**
1. Mở ô nói trên, xem giá trị 2.
2. Đổi giá trị, lưu, mở Audit Trail để xem bản ghi đổi.
3. Ghi kết quả "Không đạt" cho cùng một người nhiều lần (xem F3 về cách đếm).

**Kết quả mong đợi:** lần không đạt vượt số cho phép tạo thông báo `training.retraining_limit_passed` cho hai Trưởng bộ phận; người không đạt vẫn được xử lý bình thường.

**Trạng thái:** đã test tự động (`TrainingOwnerChoicesIntegrationTest`); chưa bấm thử trên màn hình. Giới hạn: mỗi lần không đạt đều được đếm, kể cả lần thi lại của cùng một buổi.

## Q6. Danh sách thiếu người so với ma trận

**SOP:** 5.3.4: danh sách phải gồm tất cả nhân viên thuộc phạm vi, kể cả người vắng.

**Xử lý:** khi xác nhận danh sách tham dự, hệ thống hiện những người ma trận yêu cầu mà chưa đủ đào tạo và chưa có trong danh sách. Người xác nhận phải ghi lý do (là lý do của chữ ký điện tử), không chặn. Tên và lý do vào Audit Trail. Không áp dụng cho đào tạo bổ sung.

**Truy cập:** Training Activities > mở hoạt động > nút "Confirm Attendee List" (Xác nhận danh sách tham dự); hộp xác nhận có dòng "The training matrix also asks N people who are not on the list". Quyền `training.activity.organize`.

**Thao tác:**
1. Mở một hoạt động chưa xác nhận danh sách, trong đó thiếu người ma trận yêu cầu.
2. Bấm Confirm Attendee List, đọc dòng cảnh báo.
3. Thử ký không ghi lý do, rồi ghi lý do.

**Kết quả mong đợi:** không có lý do thì bị từ chối (`TRAINING_LIST_MISSING_REASON_REQUIRED`: "Give the reason why people the training matrix asks for are not on the list."); có lý do thì xác nhận được và Audit Trail ghi tên người thiếu.

**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình. Giới hạn: lý do hỏi chính là lý do của chữ ký điện tử.

## Q7. Bản giao việc APD.0024 theo ngoại lệ

**SOP:** 5.3.8: Trưởng bộ phận lập bản giao việc (APD.0024) khi nhân viên hoàn thành tất cả mục ma trận của vị trí. Việc giao việc khi chưa học đủ bằng ngoại lệ có người khác duyệt là quyết định đã chốt trước đây (31/10/2026), SOP không quy định.

**Xử lý:** bản giao việc làm bằng ngoại lệ đã duyệt, khi xuất hoặc in giấy, in dòng "Giao việc theo ngoại lệ đã duyệt" kèm người duyệt và lý do, thay cho câu "Đã hoàn thiện đào tạo theo ma trận". Bản nháp mà đào tạo chưa đủ và chưa có ngoại lệ đã duyệt thì không xuất, không in giấy được (`TRAINING_MATRIX_INCOMPLETE`).

**Truy cập:** Training Management > Personnel Qualification > Job Assignments (Phân công công việc), mở một bản giao việc. Nút "Export" cạnh "The job assignment" (Word hoặc PDF) và nút in giấy. Quyền xem `training.job_assignment.view`; xuất bản nháp cần `training.job_assignment.manage`. Xin ngoại lệ: nút "Request Exception" (Yêu cầu ngoại lệ).

**Thao tác:**
1. Mở bản giao việc có ngoại lệ đã duyệt, bấm Export, mở file.
2. Mở một bản nháp chưa đủ đào tạo, chưa có ngoại lệ, bấm Export.

**Kết quả mong đợi:** file thứ nhất có dòng "Giao việc theo ngoại lệ đã duyệt/ Assignment by an approved exception. Người duyệt/ Approved by: ... Lý do/ Reason: ..."; thao tác thứ hai báo "The training the matrix requires for this position is not complete. Ask for an exception, or finish the training first."

**Trạng thái:** đã test tự động (`TrainingOwnerChoicesIntegrationTest`); Agent 1 đã đối chiếu mã nguồn (15/12): bản nháp đủ đào tạo, bản nháp thiếu đào tạo không có ngoại lệ, ngoại lệ đã duyệt, bản có hiệu lực không có ảnh chụp (cũ) đều xử lý đúng; câu "Đã hoàn thiện đào tạo theo ma trận" là câu duy nhất nói đào tạo đã xong trong mẫu có dấu thay thế. Chưa bấm thử trên màn hình.

## Q8. Quyền quản lý toàn bộ đề

**SOP:** không quy định.

**Xử lý:** không đổi. Vẫn không ai tự duyệt được đề của chính mình; chặn thêm cặp này sẽ làm hồ sơ Trưởng QA không gán được cho người mới.

**Truy cập / Thao tác:** không có.

**Trạng thái:** không thay đổi.

## Q9. Danh sách người còn thiếu: QA toàn nhà máy, bộ phận khác chỉ người của mình

**SOP:** 5.3.4: danh sách gồm tất cả nhân viên thuộc phạm vi. SOP không nói phạm vi của bộ phận khác QA; việc phân chia này là chủ dự án chốt (phương án A).

**Xử lý:** khi đào tạo do bộ phận QA (theo Training Properties, nếu không cài thì mã QA) tổ chức, danh sách người còn thiếu tính trên toàn nhà máy. Bộ phận khác tổ chức thì chỉ tính người của chính bộ phận đó.

**Truy cập:** như Q6 (hộp Confirm Attendee List). Quyền `training.activity.organize`.

**Thao tác:** mở hai hoạt động chưa xác nhận danh sách, một do QA tổ chức, một do bộ phận khác; so sánh danh sách người còn thiếu.

**Kết quả mong đợi:** hoạt động của QA có thể nêu người của bộ phận khác; hoạt động của bộ phận khác chỉ nêu người cùng bộ phận.

**Trạng thái:** đã test tự động; Agent 1 đã đối chiếu mã nguồn (15/12): đúng với QA; bộ phận do đơn vị đào tạo tổ chức (ví dụ HCNS) mà không có người của mình thì danh sách thiếu luôn rỗng (xem mục "Chưa xử lý" cuối tài liệu). Chưa bấm thử trên màn hình.

## Q10. Buổi tự đọc chỉ tính là đã tổ chức khi mọi người đã xác nhận

**SOP:** 5.3.6: đào tạo không xong trong tháng đăng ký thì dời sang tháng sau; 5.3.7: tự đọc thì nhân viên xác nhận bằng ký APD.0108. Một buổi tự đọc chưa đủ người xác nhận thì chưa phải đã tổ chức xong.

**Xử lý:** khi xét chuyển tháng (Q3), buổi tự đọc chỉ được coi là đã tổ chức trong tháng nếu mọi người trong buổi đã xác nhận đọc trước hết tháng. Còn người chưa xác nhận, hoặc xác nhận sau tháng, thì dòng yêu cầu vẫn được dời sang tháng sau.

**Truy cập:** Training Requirements, xem tháng dự kiến sau lần kiểm tra đầu tháng sau (như Q3). Người đọc xác nhận ở My Training (Đào tạo của tôi), quyền `training.self.view`.

**Thao tác:** có hai buổi tự đọc cùng tháng, một buổi mọi người đã xác nhận, một buổi còn người chưa xác nhận; xem tháng dự kiến sau lần kiểm tra.

**Kết quả mong đợi:** buổi đã đủ xác nhận giữ tháng; buổi còn người chưa xác nhận bị dời.

**Trạng thái:** đã test tự động; Agent 1 đã đối chiếu mã nguồn (15/12): đúng cho người còn ở trạng thái "đã mời"; có hai điểm chờ quyết định (người vắng khi tự đọc, người chỉ ghi tên) ở mục "Chưa xử lý" cuối tài liệu. Chưa bấm thử trên màn hình.

## Q11. "Đào tạo lại" chỉ cho người không đạt; người vắng là "Đào tạo bù"

**SOP:** 5.3.7: người vắng phải được bố trí đào tạo lại bằng danh sách riêng, mã theo 5.1.4 (mã gốc kèm hậu tố a, b, c). Người không đạt phải đào tạo lại. SOP không đặt tên riêng cho đào tạo cho người vắng; việc gọi là "Đào tạo bù" và việc tích ô theo loại của lần gốc là chủ dự án chốt (phương án A). Ghi chú về chữ trong SOP: 5.1.1 định nghĩa đào tạo lại là lặp lại khi lần trước không đạt.

**Xử lý:**
- **Phiếu APD.0009 (bài kiểm tra):** bản dành cho người không đạt tích ô "Đào tạo lại". Bản dành cho người vắng tích ô của hoạt động gốc (lần đầu, định kỳ hoặc đột xuất). Nếu hoạt động gốc là đào tạo bên ngoài thì không có ô nào để tích, ô để trống.
- Một hoạt động bổ sung có thể gồm cả người không đạt và người vắng; khi in bản giấy cho từng người, mỗi bản mang ô của đúng người đó. Người coi là "đã không đạt" là người có kết quả "Không đạt" ở chính chủ đề đó, trong hoạt động gốc hoặc một đợt bổ sung trước. Người không đạt chủ đề A nhưng chỉ vắng chủ đề B thì ở buổi B nhận ô của hoạt động gốc.
- **Phiếu APD.0117 (danh sách tham gia), dòng "Training Type":** đào tạo bổ sung cho người vắng in "Đào tạo bù / Make-up training". Đào tạo cho người không đạt in "Đào tạo lại / Retraining (failed assessment)". Hoạt động có cả hai loại người in "Đào tạo lại và đào tạo bù / Retraining and make-up training" (đây là phần Agent 1 thêm để nhất quán, ngoài lời dặn gốc).

**Truy cập:** Training Activities > mở hoạt động bổ sung (nhãn "Supplementary Training", tạo từ hoạt động gốc đã hoàn thành). APD.0009 giấy: nút "Download test copies" (Tải bản bài kiểm tra), chỉ khi buổi học thi giấy, hoạt động đã Notified hoặc In progress, và có file bài kiểm tra. APD.0117: nút "Print attendance sheet" (In danh sách tham gia đào tạo) hoặc xuất APD.0117. Quyền `training.activity.organize` hoặc `training.activity.conduct` (in bài kiểm tra); xuất APD.0117 chấp nhận thêm `training.activity.view`.

**Thao tác:**
1. Từ một hoạt động đã hoàn thành có người không đạt và người vắng, chọn Supplementary Training, chọn cả hai người.
2. Mở hoạt động bổ sung, tải bản bài kiểm tra giấy (dạng Word), mở file của từng người.
3. Xuất danh sách tham gia APD.0117, xem dòng loại đào tạo.

**Kết quả mong đợi:** file của người không đạt tích "Đào tạo lại"; file của người vắng tích ô của hoạt động gốc, không tích "Đào tạo lại"; APD.0117 ghi đúng loại như trên.

**Trạng thái:** đã test tự động (`TrainingFormChoicesTest`, gồm một bài chạy từ đầu đến cuối in bản giấy dạng Word cho hai người); chưa bấm thử trên màn hình.
**Giới hạn:** file bài kiểm tra đã tạo trước thay đổi này, và file APD.0117 đã tải về, không bị viết lại. File bài kiểm tra do người dùng tải lên dạng PDF không đổi được ô. Bản in giấy của hoạt động không phải bổ sung giữ nguyên như cũ. Khi hoạt động bổ sung chọn lại một bài kiểm tra của thư viện thì file mới đã dùng ô theo quy tắc trên cho cả hoạt động (người không đạt thì "Đào tạo lại"), còn ô của từng người được chỉnh lại lúc in giấy.

## Q12. APD.0117: cột "Ngày thực hiện" để trống khi buổi chưa tổ chức

**SOP:** 5.3.4 và APD.0117: danh sách lập trước buổi; ngày thực hiện được ghi khi buổi đã diễn ra. SOP không nói phải điền ngày dự kiến. Để trống là chủ dự án chốt (phương án A).

**Xử lý:** cột "Ngày thực hiện / Execution date" chỉ có ngày khi buổi đã được ghi là đã tổ chức; buổi chưa tổ chức để trống để ghi tay. Ngày dự kiến không còn xuất hiện ở bất kỳ chỗ nào của APD.0117 khi chưa tổ chức. Áp dụng cho cả mẫu cũ và mẫu có dấu thay thế; nhãn buổi và bản in giấy của các dịch vụ khác không đổi.

**Truy cập:** Training Activities > mở hoạt động > xuất APD.0117 ("Print attendance sheet" hoặc xuất APD.0117). Quyền như Q11.

**Thao tác:** xuất APD.0117 của một hoạt động có hai buổi, một buổi đã tổ chức và một buổi chưa; đọc cột Ngày thực hiện.

**Kết quả mong đợi:** buổi đã tổ chức có ngày dạng dd/MM/yyyy; buổi chưa tổ chức để trống.

**Trạng thái:** đã test tự động (`TrainingFormChoicesTest`, đường dẫn mẫu có dấu thay thế); đường mẫu cũ dùng chung cách xác định ngày nhưng chưa có test riêng cho mẫu cũ; chưa bấm thử trên màn hình.

---

## Các sửa khác trong ngày, từ kiểm tra chéo của Agent 1

## F1. Hồ sơ truy cập không được cho người giữ cả hai quyền xung đột

**SOP:** không quy định cách phần mềm chặn (xem Q1).
**Xử lý:** thêm một bộ quyền vào hồ sơ truy cập, hoặc bật một hồ sơ, bị từ chối nếu một người đang giữ hồ sơ sẽ có cặp bị chặn. Hai cách còn lại (bật hồ sơ bằng màn sửa cơ bản; thêm cả hai quyền trong một lần lưu) cũng đã đóng.
**Truy cập:** Security & Authorization > Access Profiles (Hồ sơ Truy cập), quyền `security.access_profiles.view`.
**Thao tác:** thêm vào một hồ sơ đang có người giữ một bộ quyền tạo ra cặp bị chặn, rồi lưu.
**Kết quả mong đợi:** bị từ chối, nêu cặp xung đột.
**Trạng thái:** đã test tự động. Giới hạn: tài khoản không Active không được kiểm khi hồ sơ đổi, hay khi kích hoạt lại.

## F2. Kiểm tra giảng viên khi gửi duyệt hoạt động

**SOP:** 5.1.
**Xử lý:** điều kiện giảng viên (Q4) cũng được kiểm trước khi hoạt động gửi duyệt, không chỉ khi báo người tham gia.
**Truy cập:** Training Activities > mở hoạt động > gửi duyệt nội dung. Quyền `training.activity.organize`.
**Thao tác:** đặt giảng viên không đủ điều kiện rồi gửi duyệt.
**Kết quả mong đợi:** bị từ chối ngay ở bước gửi duyệt.
**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình.

## F3. Cách đếm lần đào tạo lại (cho Q5)

**SOP:** không quy định.
**Xử lý:** số lần không đạt được đếm theo từng chủ đề (không cộng các chủ đề khác nhau). Trưởng bộ phận được tìm theo bộ phận ghi trên tài khoản của người không đạt.
**Truy cập:** như Q5 (thông báo gửi về hộp thông báo của hai Trưởng bộ phận).
**Thao tác:** như Q5.
**Kết quả mong đợi:** lần không đạt của chủ đề khác không làm tăng bộ đếm.
**Trạng thái:** đã test tự động. Lỗi cộng dồn giữa hoạt động gốc và các đợt bổ sung (chủ đề "Supplementary training: ...") đã được sửa trong `TrainingSuspensionService` và có test `failuresOfTheOriginalAndOfItsSupplementaryTrainingsAddUp`. Agent 1 phát hiện khi đối chiếu rằng cách khớp ban đầu chỉ đúng khi buổi gốc có một chủ đề (buổi bổ sung gộp các chủ đề thành một dòng "A; B"); đã sửa bằng cách so khóa gộp của cả buổi, có test `failuresAddUpWhenTheSessionHasSeveralTopics` (đỏ khi chưa sửa, xanh sau khi sửa).

## F4. Danh sách thiếu người cho phiên bản mới và đào tạo định kỳ (Q6)

**SOP:** 5.3.4.
**Xử lý:** người chưa học phiên bản đang dạy (hoặc phiên bản sau) được liệt kê; đào tạo định kỳ liệt kê mọi người ma trận nêu; đào tạo lại không có danh sách này. Việc "có trong danh sách" hay "đã học" được xét theo từng chủ đề; tên ghi vào Audit Trail không còn bị cắt.
**Truy cập:** như Q6.
**Thao tác:** như Q6, với hoạt động của phiên bản mới và hoạt động định kỳ.
**Kết quả mong đợi:** danh sách thiếu người đúng như mô tả.
**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình.

## F5. APD.0024 nhận ra chức danh QM, QP, Trưởng...

**SOP:** 5.3.8 (bản giao việc có chữ ký các cấp).
**Xử lý:** chỉnh mẫu nhận dạng chức danh khi in bản giao việc để nhận đúng chức danh QM, QP, Trưởng...
**Truy cập / Thao tác:** như Q7 (xuất bản giao việc, xem các ô chữ ký).
**Kết quả mong đợi:** các chữ ký được xếp đúng ô.
**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình.

## F6. APD.0117: đào tạo lại không in là "Đột xuất"

**SOP:** 5.1.1 (đào tạo lại là lặp lại khi lần trước không đạt).
**Xử lý:** hoạt động loại đào tạo lại in "Đào tạo lại / Retraining". Từ Q11, đào tạo cho người vắng in "Đào tạo bù".
**Truy cập / Thao tác:** như Q11.
**Kết quả mong đợi:** như Q11.
**Trạng thái:** đã test tự động.

## F7. APD.0011: chữ ký người lập

**SOP:** 5.3.1 và APD.0011 (ma trận do Trưởng bộ phận lập, trình các cấp phê duyệt).
**Xử lý:** chữ ký người lập được in trước chữ ký của những người duyệt.
**Truy cập:** Training Management > Training Programme > Training Matrix (Ma trận Đào tạo), quyền `training.matrix.view`; xuất APD.0011 của một ma trận đã có chữ ký.
**Thao tác:** mở ma trận có chữ ký, xuất file Word hoặc PDF.
**Kết quả mong đợi:** có khối chữ ký người lập, đứng trước khối chữ ký người duyệt.
**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình.

## F8. Audit Trail ghi cả kết quả cũ của lần đánh giá thứ hai

**SOP:** không quy định; theo quy tắc chung của hệ thống (mỗi thay đổi ghi giá trị cũ và mới).
**Xử lý:** khi một người được ghi kết quả đánh giá lần thứ hai, điểm cũ và kết quả cũ được ghi trong Audit Trail.
**Truy cập:** Training Activities > mở hoạt động > tab Audit Trail.
**Thao tác:** ghi kết quả đánh giá lần hai cho một người, mở tab Audit Trail.
**Kết quả mong đợi:** bản ghi nêu điểm và kết quả cũ cạnh điểm và kết quả mới.
**Trạng thái:** sửa xong, chạy cùng bộ test liên quan, không có test riêng; chưa bấm thử trên màn hình.

---

## Bốn sửa của bản V1014 (chỉnh theo SOP.0003, từ bản ghi thay đổi `TRAINING_SOP_ALIGNMENT_2026_12_15_CHANGE_RECORD.md`)

## V1. Nội dung hằng năm thứ tư "Xu hướng lỗi"

**SOP:** 5.3.2: nội dung hằng năm gồm GMP chung; toàn vẹn dữ liệu và kỹ thuật vô trùng; xu hướng lỗi từ đánh giá, khiếu nại, OOS, CAPA, quan sát tại xưởng.
**Xử lý:** thêm nội dung bắt buộc thứ tư "Error trends" (từ khóa `trend`), nhắc như ba nội dung kia. Hộp thoại không còn kể tên từng nội dung.
**Truy cập:** Training Requirements, nút "Required Contents" (Nội dung bắt buộc). Quyền `training.requirement.view`.
**Thao tác:** bấm Required Contents, đọc danh sách.
**Kết quả mong đợi:** có bốn nội dung, trong đó "Error trends".
**Trạng thái:** đã test tự động; DEV đã đọc lại dữ liệu từ cơ sở dữ liệu. Giới hạn: nội dung được nhận qua một từ khóa trong tên dòng, nên tên tiếng Việt như "Xu hướng lỗi" không khớp từ khóa `trend`; đổi từ khóa ngay trong Required Contents.

## V2. Giảng viên của phiên bản tài liệu đầu tiên

**SOP:** 5.3.6: lần đầu ban hành (phiên bản 01), bộ phận soạn thảo đào tạo cho mình và các bộ phận liên quan.
**Xử lý:** buổi chuẩn bị cho từng bộ phận đề xuất Trưởng bộ phận soạn thảo làm giảng viên; nếu bộ phận đó chưa có Trưởng đang hoạt động thì không đề xuất ai. Bản nâng phiên bản không đổi. Người tổ chức đổi được giảng viên.
**Truy cập:** Training Activities > mở hoạt động của tài liệu phiên bản đầu > tab General Information, phần buổi.
**Thao tác:** tạo hoạt động đào tạo từ tài liệu phiên bản đầu, xem giảng viên đề xuất.
**Kết quả mong đợi:** giảng viên là Trưởng bộ phận soạn thảo.
**Trạng thái:** đã test tự động (`TrainingSopAlignmentIntegrationTest`); chưa bấm thử trên màn hình. Các buổi đã tạo từ trước không đổi.

## V3. Người tham gia của buổi

**SOP:** 5.3.6.
**Xử lý:** người không có trong danh sách của một bộ phận là giảng viên của buổi đó, không còn luôn là Trưởng bộ phận. Trưởng bộ phận liên quan mà không dạy thì là người tham gia nếu có tên trong danh sách.
**Truy cập:** Training Activities > mở hoạt động > tab Participants.
**Thao tác:** xem danh sách người tham gia của buổi vừa chuẩn bị.
**Kết quả mong đợi:** như mô tả.
**Trạng thái:** đã test tự động; chưa bấm thử trên màn hình.

## V4. Đổi mô tả vị trí công việc thì báo Trưởng bộ phận

**SOP:** 5.3.1: ma trận phải cập nhật khi đổi mô tả công việc.
**Xử lý:** khi mô tả của một Vị trí Công việc đổi, sự kiện `training.job_description_changed` gửi một lần cho Trưởng bộ phận (trong hệ thống và e-mail, tiếng Anh và tiếng Việt). Không gửi nếu chính Trưởng bộ phận đổi, nếu bộ phận chưa có Trưởng đang hoạt động, hoặc với vị trí mới.
**Truy cập:** System Administration > Training Administration > Work Positions (Vị trí Công việc); thông báo ở hộp thông báo của Trưởng bộ phận. Cấu hình thông báo: Training Notifications.
**Thao tác:** dùng tài khoản không phải Trưởng bộ phận, sửa mô tả một vị trí, lưu; mở hộp thông báo của Trưởng bộ phận.
**Kết quả mong đợi:** một thông báo duy nhất về thay đổi mô tả.
**Trạng thái:** đã test tự động; DEV đã đọc lại sự kiện và hai bản tiếng Việt từ cơ sở dữ liệu; chưa kích hoạt thông báo, chưa nhận e-mail trên màn hình.

---

## Chưa xử lý - chờ chủ dự án

Các điểm dưới đây do Agent 1 phát hiện khi đối chiếu mã nguồn ngày 15/12/2026. Chưa sửa; mỗi điểm có khuyến nghị.

### C1. (ĐÃ SỬA 15/12, V1017) Đào tạo bù đã đạt nhưng không được tính vào ma trận khi chủ đề chỉ có tên [chủ dự án đã duyệt, đã làm, đã đối chiếu: xem cuối mục]

**SOP:** 5.3.7: người vắng học bù bằng danh sách riêng, sau đó hồ sơ cá nhân phải ghi nhận; người học bù đạt thì coi như đã được đào tạo chủ đề đó.
**Hiện trạng:** chủ đề của buổi bổ sung được ghi "Supplementary training: <chủ đề gốc>". Hồ sơ đào tạo sinh ra từ buổi đó mang đúng chữ này. Với yêu cầu chỉ có tên chủ đề (không có số tài liệu), hàm `training_requirement_state` so khớp bằng `training_topic_key`, không bỏ tiền tố, nên yêu cầu vẫn ở trạng thái MISSING dù người đã học bù và đạt. Trên DEV có 14 hồ sơ mang tiền tố này, 10 hồ sơ không có số tài liệu. Cùng cách so khớp có ở: kiểm tra giảng viên "đã học nội dung" (`TrainingTrainerService`), hoàn thành ma trận (`TrainingMatrixCompletionService`), rà soát nhân sự (`TrainingPersonnelReviewService`), tuân thủ (`TrainingComplianceService`).
**Khuyến nghị:** sửa hàm cơ sở dữ liệu `training_topic_key` để bỏ tiền tố "supplementary training: " (một migration, hàm ở V685, có chữ IMMUTABLE nên cần tạo lại hàm; chưa thấy chỉ mục nào dùng nó). Cách này sửa cả hồ sơ cũ mà không viết lại hồ sơ (hồ sơ chỉ được thêm, không sửa). Cần chạy lại kiểm tra ma trận trên DEV để đối chiếu 10 hồ sơ nói trên. Thay vào đó có thể ghi chủ đề gốc vào hồ sơ từ nay về sau, nhưng cách này không sửa hồ sơ đã có.
**Truy cập để kiểm tra:** Training Management > Training Records & Compliance > Training Compliance (Tuân thủ Đào tạo), xem người đã học bù có còn bị liệt kê thiếu không.

### C2. (ĐÃ SỬA 15/12) Buổi gốc có nhiều chủ đề: lần không đạt không cộng được

**Hiện trạng:** buổi bổ sung gộp các chủ đề của buổi gốc thành một dòng "Supplementary training: A; B", còn buổi gốc có hai dòng chủ đề "A" và "B". Chỗ đếm lần không đạt (`TrainingSuspensionService`, bỏ tiền tố rồi so từng dòng) vì vậy chỉ đúng khi buổi gốc có một chủ đề.
**Khuyến nghị:** so khớp theo khóa gộp (các chủ đề sắp theo tên, nối bằng "; ", bỏ tiền tố), như hàm `TrainingMakeUp.failedBefore` đang làm cho phiếu in; hoặc lưu mã buổi gốc vào buổi bổ sung và đếm theo mã đó.

### C3. (ĐÃ SỬA 15/12) Danh sách người còn thiếu của đơn vị đào tạo không có người riêng (Q9) [chủ dự án đã duyệt, đã làm, đã đối chiếu: xem cuối mục]

**Hiện trạng:** đào tạo do một đơn vị đào tạo tổ chức (ví dụ HCNS cho nội quy, an toàn lao động) mà đơn vị đó không phải QA chỉ xét người của chính đơn vị; nếu đơn vị không có người nào trong ma trận thì danh sách người thiếu luôn rỗng và bước ghi lý do không bao giờ hiện.
**Khuyến nghị:** coi đơn vị HCNS cài trong Training Properties (đã có `hrDepartmentId`) và buổi có "training unit" khác đơn vị tổ chức như toàn nhà máy; hoặc ghi rõ đây là hạn chế đã chấp nhận.

### C4. (ĐÃ SỬA 15/12) Người vắng hoặc chỉ ghi tên trong buổi tự đọc (Q10) [chủ dự án đã duyệt, đã làm, đã đối chiếu: xem cuối mục]

**Hiện trạng:** người có trạng thái "Vắng mặt" (không đọc được, sẽ học bù) không chặn việc giữ tháng; người "đã mời" nhưng có báo vắng trước vẫn chặn; người chỉ ghi tên (vai trò NAME_ONLY) ở trạng thái "đã mời" trước đây cũng chặn dù không phải đọc: trường hợp này ĐÃ SỬA 15/12 (không còn chặn). Hai trường hợp còn lại (người vắng, người báo vắng trước) chưa thống nhất.
**Khuyến nghị:** thống nhất một quy tắc: chỉ xét người có vai trò TRAINEE, không có báo vắng trước và không ở trạng thái "Vắng mặt". Cần chủ dự án chốt vì lời chốt Q10 ("mọi người đã xác nhận") chưa nêu các trường hợp này.

### Cách xử lý đã làm cho C1, C3, C4 (chủ dự án chọn "làm theo khuyến nghị", 15/12/2026)

- **C1 - SOP 5.3.7.** Hàm `training_topic_key` bỏ tiền tố "supplementary training: " (migration V1017); hồ sơ không bị viết lại. Truy cập để kiểm tra: Training Management > Training Records & Compliance > Training Compliance, mục người còn thiếu. Thao tác: cho một người đạt đào tạo bổ sung của một chủ đề chỉ có tên, rồi mở Training Compliance. Kết quả: chủ đề đó không còn bị tính "thiếu" cho người này. Trạng thái: đã test tự động; trên DEV chưa có yêu cầu nào đổi trạng thái (14 hồ sơ có tiền tố đều là dữ liệu thử RUN24).
- **C3 - SOP 5.3.4.** Danh sách người còn thiếu tính toàn nhà máy khi bộ phận tổ chức là QA hoặc HCNS cài trong Training Properties (mục QA/HR department), hoặc khi một buổi có "Training unit" là HR hoặc QA. Thao tác: Training Activities > mở hoạt động ở trạng thái Planned > General Information, chọn buổi có Training unit HR, rồi bấm xác nhận danh sách và xem cảnh báo người còn thiếu. Trạng thái: đã test tự động.
- **C4 - SOP 5.3.6.** Buổi tự đọc chỉ bị coi là chưa tổ chức khi còn người vai trò Trainee, không ở trạng thái Vắng mặt, không báo vắng trước, mà chưa xác nhận đọc đến hết tháng. Trạng thái: đã test tự động.
- **C2.** Giữ phần đã sửa (so khóa gộp của cả buổi). Phương án khác (lưu mã buổi gốc vào buổi bổ sung) cần thêm một migration, chưa làm.

---

## Kết quả đối chiếu C1, C3, C4 (chủ dự án đã duyệt cách xử lý; Agent 2 đã làm; Agent 1 đã đọc mã nguồn, chưa bấm thử trên màn hình)

### C1. Hàm `training_topic_key` bỏ tiền tố "Supplementary training: " (V1017)

- **Xử lý:** hàm bỏ tiền tố (kể cả lặp), nên hồ sơ đào tạo bổ sung đã đạt tính cho yêu cầu chỉ có tên chủ đề. Hồ sơ cũ không bị viết lại.
- **Truy cập để xem:** Training Management > Training Records & Compliance > Training Compliance; người đã học bù và đạt không còn bị liệt kê thiếu chủ đề đó.
- **Đã đối chiếu:** hồ sơ chỉ được ghi cho người có kết quả "Đạt" (hàm `writeRecords`), nên người chỉ không đạt không được tính là đã học. Mọi nơi gọi hàm này (các hàm SQL V870, V872, V901, V921, V989, V1011 và mã Java) so khớp hồ sơ hoặc dòng yêu cầu; không có chỉ mục, cột tính sẵn hay view dùng hàm, nên thay hàm IMMUTABLE là an toàn. Giờ giảng viên của buổi bổ sung cũng được tính là đã học chủ đề (cùng cách tính như giảng viên buổi gốc).
- **Còn hở 1 (đã báo Agent 2):** buổi bổ sung gộp nhiều chủ đề của buổi gốc thành một dòng "A; B", nên với buổi gốc có nhiều chủ đề, hồ sơ vẫn không khớp từng yêu cầu "A" hay "B". Trên DEV hiện không có hồ sơ như vậy (14 hồ sơ có tiền tố, 0 hồ sơ nhiều chủ đề), nhưng có 27 buổi có nhiều hơn một chủ đề nên lỗi có thể xảy ra về sau. Đề xuất: khi tạo buổi bổ sung, ghi mỗi chủ đề gốc là một dòng chủ đề riêng "Supplementary training: A", "Supplementary training: B" (và sửa chỗ đếm lần không đạt, C2, cho khớp).
- **Còn hở 2 (đã báo Agent 2):** `TrainingComplianceService.plannedTrainings` (tìm buổi đang lên kế hoạch cho một chủ đề để thêm người) và `suggestedParticipants` giờ cũng thấy buổi bổ sung theo tên chủ đề; trước đây chỉ thấy theo số tài liệu. Buổi bổ sung dành cho người đã chọn, nên nên loại hoạt động có `parent_activity_id` khỏi hai chỗ này.

### C3. Đơn vị công ty (HCNS, QA) đào tạo cho toàn nhà máy

- **Xử lý:** danh sách người còn thiếu tính toàn nhà máy khi bộ phận tổ chức là QA hoặc HCNS (theo Training Properties), hoặc khi có buổi chưa hủy mà đơn vị đào tạo là HR hay QA. Đào tạo bổ sung và đào tạo lại vẫn không có danh sách này.
- **Truy cập để xem:** hộp "Confirm Attendee List" như Q6.
- **Đã đối chiếu:** đúng cho các loại hoạt động có danh sách; loại EXTERNAL chạy như trước; đơn vị RELATED không đổi.
- **Còn hở (đã báo Agent 2):** quyết định toàn nhà máy tính cho cả hoạt động (một giá trị chung), không tính theo từng buổi. Một hoạt động có buổi 1 đơn vị QA và buổi 2 đơn vị RELATED sẽ tìm người toàn nhà máy cho cả chủ đề của buổi 2. Mong đợi: chỉ buổi có đơn vị HR hoặc QA mới tính toàn nhà máy; buổi khác chỉ tính người của bộ phận tổ chức. Cần đưa điều kiện `s.training_unit in ('HR','QA')` vào truy vấn theo từng buổi.

### C4. Buổi tự đọc: chỉ người đọc còn nợ mới giữ tháng

- **Xử lý:** một người chặn việc chuyển tháng khi là TRAINEE, không có tên ngoài, không ở trạng thái "Vắng mặt", không báo vắng trước, và còn ở trạng thái "đã mời" hoặc xác nhận đọc sau cuối tháng.
- **Truy cập để xem:** Training Requirements (tháng dự kiến) như Q3 và Q10.
- **Đã đối chiếu:** người ở trạng thái ONLINE hoặc ATTENDED không chặn (không thể xảy ra trong tự đọc ngoài việc ghi tay); người đã xác nhận đọc (READ_CONFIRMED) trong tháng không chặn, sau tháng thì chặn; trạng thái "đã mời" kèm giờ đọc không xảy ra vì hai trường được ghi cùng lúc; lý do báo vắng chỉ được lưu rỗng thành NULL (mã ghi `null` khi lý do trống), nên điều kiện `planned_absence is null` đúng. Không có lỗi.

### Sửa sau khi Agent 1 đối chiếu C1, C3, C4 (15/12/2026)

- **C3 theo từng buổi:** chỉ buổi có Training unit HR hoặc QA (hoặc hoạt động do QA/HCNS tổ chức) mới tính toàn nhà máy; các buổi khác của cùng hoạt động vẫn chỉ tính người của bộ phận. Đã sửa và có test.
- **C1, buổi nhiều chủ đề:** buổi đào tạo bổ sung nay giữ một dòng chủ đề cho mỗi chủ đề của buổi gốc ("Supplementary training: A", "...: B") để hồ sơ của nó tính được cho từng yêu cầu. Đã sửa và có test. Buổi bổ sung cũ (một dòng gộp) vẫn được cộng đúng trong số lần đào tạo lại; DEV không có buổi nhiều chủ đề nào như vậy.
- **C1, phụ thuộc:** đào tạo bổ sung không còn hiện trong Training Compliance như chỗ trống để thêm người khác, và buổi bổ sung không gợi ý người theo tên chủ đề (nó dành cho người được chọn).
