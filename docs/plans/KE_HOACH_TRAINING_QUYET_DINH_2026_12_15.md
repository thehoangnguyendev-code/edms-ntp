# Hoàn thiện phân hệ Training theo SOP.0003 v2.0.0 — Phân loại hiện trạng và các điểm cần chốt

Ngày: 15/12/2026. Trạng thái: **đã chốt theo đề xuất, đang làm**. Q2: **admin giữ nguyên quyền để test** (chủ dự án 15/12). Riêng Q1: giữ hai quyết định cũ (yêu cầu đào tạo lập/duyệt không khóa, 13/12; ghi/duyệt kết quả chỉ cảnh báo, 09/12) — xem DECISION_LOG, mục TRAINING-OWNER-CHOICES-2026-12-15.
Tài liệu này không phải phê duyệt GMP.

Yêu cầu chi tiết (66 yêu cầu, do Agent 1 đọc SOP và biểu mẫu, không đọc code):
[KE_HOACH_TRAINING_YEU_CAU_CHI_TIET_2026_12_15.md](KE_HOACH_TRAINING_YEU_CAU_CHI_TIET_2026_12_15.md)

Cách đối chiếu: đọc code và đọc dữ liệu DEV (chỉ đọc). Chưa bấm thử trên màn hình cho đợt này.

## 1. Giữ nguyên (đã có và đúng theo code đã đọc)

| Nhóm | Yêu cầu | Ghi chú |
|---|---|---|
| Mã đào tạo, sổ cấp mã, hoãn giữ mã | REQ-TR-015 đến 020 | Sổ hiện lý do hoãn |
| Ma trận, quản lý cấp cao, đánh giá tác động trước khi tổ chức | REQ-TR-021 đến 027 | Ai được duyệt do phân quyền |
| Yêu cầu đào tạo hằng năm và sau rà soát | REQ-TR-029 đến 033 | Hạn để nhắc, không chặn |
| Điểm danh, học bù mã a/b/c, điểm đạt 70%, tự đọc, hạn 7 ngày | REQ-TR-045 đến 053 | Tự chấm bài và tự xác nhận tự đọc của mình đã bị chặn |
| Ba chữ ký của danh sách tham gia | REQ-TR-054 | |
| Bản giao việc, chữ ký mẫu, hồ sơ, giữ 10 năm, chuyển vị trí | REQ-TR-055 đến 066 | |
| Số ngày nhắc hạn cấu hình được | — | Đã có trong Training Properties |
| Người duyệt vắng | — | Đã có quyền chuyển người duyệt (`training.approval.reassign`) |

## 2. Cần sửa

1. **Chủ đề tự chuyển sang tháng sau dù đã đào tạo trong tháng** (REQ-TR-044). Phần mềm chỉ coi là xong khi QA đã xác nhận.
2. **Quy tắc tách quyền của Training chưa đủ.** Cơ chế đã có (khóa ô trên giao diện, API chặn khi quyền đến tay người dùng). Mới chặn 2 cặp: ma trận, hồ sơ giấy.
3. **Vi phạm có sẵn trên DEV:** `admin`, `approver.test1`, `user.a.test` giữ cả quyền soạn và quyền duyệt.
4. **Kẽ nhỏ ở API:** bộ quyền chưa gán cho ai mà chứa cả hai quyền xung đột vẫn lưu được.

## 3. Làm mới

Chưa thấy tính năng lớn nào còn thiếu trong các mục đã đọc. Những phần mới (nếu có) đến từ lựa chọn ở mục 5.

## 4. Chưa kiểm (sẽ làm trong vòng kiểm tra chéo)

- Từng trường của file xuất APD.0009, 0011, 0014, 0024, 0108, 0117, 0118, FRM.0044 so với biểu mẫu gốc.
- Từng sự kiện Audit Trail theo từng đối tượng (mục 4.2 của bản yêu cầu chi tiết).
- Từng thông báo N-01 đến N-22.
- Chạy thử trên màn hình.

## 5. Các điểm cần chốt

### Q1. Tách quyền soạn và duyệt chặn theo cách nào
Vướng với SOP: Trưởng đơn vị vừa tổ chức đào tạo của đơn vị mình vừa duyệt nội dung (5.3.5, 5.3.6), và vừa lập vừa ký bản giao việc (5.3.8).
- [x] A (đề xuất) Chặn ngay khi gán quyền cho các cặp: ma trận, yêu cầu đào tạo, ngân hàng đề/kết quả đánh giá, hồ sơ giấy. Nội dung đào tạo và bản giao việc chỉ chặn theo từng bản ghi.
- [ ] B Chặn khi gán quyền cho **mọi** cặp soạn/duyệt của Training, đúng nguyên văn yêu cầu. Trưởng đơn vị sẽ phải chọn một trong hai quyền.
- [ ] C Giữ như hiện nay: chỉ chặn theo từng bản ghi.

### Q2. Ba tài khoản DEV đang giữ cả hai quyền (chỉ áp dụng khi chọn A hoặc B)
- [x] A (đề xuất) Gỡ quyền duyệt khỏi `admin`; hai tài khoản thử giữ lại, ghi là tài khoản thử.
- [ ] B Gỡ quyền duyệt khỏi cả ba.
- [ ] C Chỉ liệt kê, không gỡ.

### Q3. Chủ đề tự chuyển tháng
- [x] A (đề xuất) Đã có buổi đào tạo trong tháng thì không chuyển, dù còn chờ QA xác nhận.
- [ ] B Giữ như hiện nay.

### Q4. Điều kiện giảng viên
Hiện nay (bạn đã chấp nhận ở D-OA-1, D-10, ngày 29/10/2026): đã đào tạo GMP và có một trong ba: đã học nội dung, tham gia tài liệu, hoặc được cấp quyền giảng viên. SOP 5.1 chặt hơn.
- [x] A (đề xuất) Siết theo SOP: đã học nội dung **và** (tham gia tài liệu, hoặc là Trưởng đơn vị, hoặc được cấp quyền giảng viên). Quyền giảng viên thay cho "giám sát". Ngoại lệ có duyệt vẫn giữ.
- [ ] B Giữ như đã chấp nhận.

### Q5. Số lần đào tạo lại khi không đạt
SOP không quy định. Phần mềm chưa thấy giới hạn.
- [x] A (đề xuất) Cấu hình số lần (mặc định 2); quá thì báo Trưởng đơn vị và QA, không chặn.
- [ ] B Không giới hạn (như hiện nay).
- [ ] C Giới hạn cứng.

### Q6. Danh sách thiếu người so với ma trận (SOP 5.3.4)
- [x] A (đề xuất) Khi xác nhận danh sách, hiện những người ma trận yêu cầu mà chưa có trong danh sách; người lập ghi lý do; không chặn.
- [ ] B Giữ như hiện nay.

## 6. Đã chốt trước đây — không hỏi lại (muốn đổi thì ghi số)

| # | Nội dung | Quyết định đã ghi |
|---|---|---|
| 1 | Không đạt: chỉ gắn cờ "tạm ngừng việc" và thông báo, không chặn chức năng | D-12, 31/10/2026 |
| 2 | Học bù không có hạn cố định, nhắc hằng tuần | 31/10/2026 |
| 3 | Còn người vắng vẫn ban hành được phiên bản tài liệu | 31/10/2026 |
| 4 | Giao việc khi chưa học đủ: được nếu ngoại lệ có người khác duyệt | 31/10/2026 |
| 5 | Người duyệt nội dung chọn tự do, có ghi chú khi khác Trưởng đơn vị và QA | DEC-TRAINING-2026-12-04-02 |
| 6 | Tự đọc chỉ ký điện tử | 31/10/2026 |

## 7. Sau khi tick

1. Ghi Decision Log cho Q1–Q6.
2. Mỗi hạng mục: phân tích ảnh hưởng, viết test trước, sửa, chạy test trên bản sao.
3. Kiểm tra chéo: Agent 1 đối chiếu lại với SOP, gồm cả mục 4 ở trên.
4. Đưa lên DEV. Không commit nếu bạn chưa yêu cầu.

## 8. Cần chốt sau kiểm tra chéo (15/12) — tick một ô mỗi mục


**Chủ dự án chọn A cho cả sáu mục (15/12/2026, "làm theo đề xuất"). Đã làm trên DEV, xem `HUONG_DAN_DOI_CHIEU_TRAINING_2026_12_15.md`.**

### Q7. Bản giao việc (APD.0024) luôn in "Đã hoàn thiện đào tạo theo ma trận"
Câu này sai khi giao việc bằng ngoại lệ (DEV có 13 bản) và khi còn bản nháp.
- [x] A (đề xuất) Có ngoại lệ: thay câu đó bằng dòng "Giao việc theo ngoại lệ đã duyệt" kèm người duyệt và lý do. Chưa duyệt: không cho xuất.
- [ ] B Giữ câu của biểu mẫu, thêm dòng ngoại lệ bên dưới.
- [ ] C Giữ như hiện nay.

### Q8. Quyền "quản lý toàn bộ đề" cũng soạn được đề mà không bị cặp chặn mới
- [x] A (đề xuất) Giữ như hiện nay: vẫn không ai tự duyệt được đề của mình; chặn thêm sẽ làm hồ sơ Trưởng QA không gán được cho người mới.
- [ ] B Chặn cả cặp này và tách quyền của hồ sơ Trưởng QA.

### Q9. Danh sách người còn thiếu gồm người của mọi bộ phận
- [x] A (đề xuất) Đào tạo do QA tổ chức: toàn nhà máy. Bộ phận khác tổ chức: chỉ người của bộ phận đó.
- [ ] B Giữ như hiện nay.

### Q10. Buổi tự đọc được coi là đã tổ chức khi mới một bộ phận xác nhận
- [x] A (đề xuất) Chỉ coi là đã tổ chức khi mọi người trong buổi đã xác nhận đọc.
- [ ] B Giữ như hiện nay.

### Q11. Người vắng học bù bị tích "Đào tạo lại" trên phiếu APD.0009
- [x] A (đề xuất) Chỉ tích "Đào tạo lại" cho người không đạt.
- [ ] B Giữ như hiện nay.

### Q12. APD.0117 ghi ngày dự kiến vào cột "Ngày thực hiện" khi buổi chưa tổ chức
- [x] A (đề xuất) Để trống để ghi tay.
- [ ] B Giữ như hiện nay.

Các điểm nhỏ còn lại (mã ở đầu trang APD.0024, ai được ký ô Trưởng phòng QA trên APD.0014, dòng chân trang biểu mẫu, một số thông báo): xem
báo cáo kiểm tra chéo, sẽ hỏi ở đợt sau.
