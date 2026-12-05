# Phương án cho các việc còn lại của Training Management (2026-12-04)

**Viết cho:** chủ dự án, để chọn phương án trước khi dựng. **Nguồn:** SOP.0003.02 (mục 3, 4, 5.1.1, 5.1.4, 5.3.3 đến 5.3.6, 5.3.10), PLAN-TR-005, GAP-TR-007, Decision Log (DEC-TRAINING-2026-11-23-10 đến -13, 2026-11-24-1, 2026-11-30-02) và mã hiện tại. Chưa sửa code.

Đánh dấu ★ là phương án khuyên dùng. Bạn chỉ cần tick vào ô muốn chọn.

> **Trạng thái 2026-12-04:** chủ dự án đã đồng ý điểm 2, 3, 4 và quyết điểm 5. Các điểm này đã dựng trên DEV, chưa deploy, chưa commit (DEC-TRAINING-2026-12-04-01). Chưa làm bộ lọc đơn vị trên lưới ma trận. Điểm 7: chủ dự án chọn A (luôn 2 người; khi QA tự tổ chức, trưởng QA/QM cùng một người khác bất kỳ đủ điều kiện được coi là đúng 5.3.5), đã dựng (DEC-TRAINING-2026-12-04-02). Điểm 6 còn chờ.

---

## 1. Giai đoạn 3 (PLAN-TR-005): thực ra đã dựng gần hết

Ngày 2026-11-24 đã dựng: thẻ buổi học, hộp thoại thêm hoặc sửa buổi, nhiều chủ đề trong một buổi, sao chép buổi (kèm người), tài liệu và bài kiểm tra riêng cho từng buổi (V847). Trong 4 câu hỏi của PLAN-TR-005:
- Câu 1 (giao diện A/B/C): đã làm theo A (thẻ và hộp thoại).
- Câu 3 (một người học nhiều buổi): đã chốt là **được**.
- Còn lại câu 2 và câu 4, chính là mục 2 và mục 3 bên dưới.

- [ ] Đồng ý đóng PLAN-TR-005 sau khi làm xong mục 2 và mục 3.

## 2. Thêm người vào buổi học được tạo sau khi danh sách đã xác nhận

**Lỗi hiện tại:** server vẫn cho thêm buổi khi danh sách đã xác nhận (`list_prepared_by` đã có), nhưng sau đó lại chặn thêm người (`TRAINING_LIST_LOCKED`). Kết quả là có một buổi không ai học, và không gửi duyệt được (vì thiếu người ở mọi buổi).

**SOP nói:** 5.3.4 yêu cầu danh sách (APD.0117) được lập **trước** buổi đào tạo và gồm tất cả người trong phạm vi. SOP không nói về việc sửa danh sách đã xác nhận.

| | Phương án | Được | Mất |
|---|---|---|---|
| ★ A | **Thêm buổi thì bỏ xác nhận danh sách.** Hệ thống hỏi trước: "Danh sách đã xác nhận sẽ phải xác nhận lại". Ghi Audit Trail. Người lập danh sách thêm người cho buổi mới rồi ký xác nhận lại. | Không bị kẹt; danh sách cuối cùng vẫn có một chữ ký xác nhận đầy đủ, đúng 5.3.4 | Phải ký lại một lần |
| B | Chặn thêm buổi khi danh sách đã xác nhận. Muốn thêm thì phải bấm "Bỏ xác nhận danh sách" trước (có lý do). | Rõ ràng, không có gì tự động | Thêm một bước; cần thêm nút mới |
| C | Cho thêm người vào riêng buổi mới, không cần xác nhận lại | Nhanh | Phần người mới không có ai xác nhận, trái 5.3.4 |

Cả ba phương án đều chỉ áp dụng khi hoạt động còn ở Planned. Từ Pending Approval trở đi, vẫn phải dùng Edit Content như hiện nay.

- [ ] A ★  - [ ] B  - [ ] C

## 3. Lặp một buổi học vào nhiều ngày

**SOP nói:** 5.1.4 cho phép một mã đào tạo gồm một chủ đề và nhiều buổi (nhiều nhóm, nhiều ca, nhiều ngày). Đây là trường hợp B của PLAN-TR-005, ví dụ một SOP đào tạo cho ba ca vào ba ngày.

| | Phương án | Mô tả |
|---|---|---|
| ★ A | **Nút "Lặp vào ngày khác" trên thẻ buổi** | Chọn nhiều ngày trên lịch. Hệ thống tạo mỗi ngày một buổi, cùng chủ đề, hình thức, đánh giá, giảng viên, địa điểm, tài liệu và bài kiểm tra; **không** sao chép người, vì mỗi ca thường là một nhóm khác. Có bước xem lại danh sách buổi sẽ tạo trước khi lưu. Tạo tất cả trong một giao dịch: lỗi một buổi thì không buổi nào được tạo. |
| B | Chỉ giữ "Sao chép buổi" như hiện nay | Mỗi lần sao chép là một buổi, rồi sửa ngày. Không phải làm gì thêm. |
| C | Như A nhưng có ô "Chép cả người" | Dùng khi cùng một nhóm học nhiều ngày (ví dụ chủ đề dài chia nhiều buổi). |

Ngày nằm ngoài hạn (10 ngày, 5.1.3) hoặc ngoài tháng đã đăng ký (5.3.6) thì **cảnh báo, không chặn**, như hiện nay.

- [ ] A ★  - [ ] B  - [ ] C

## 4. Các chức năng theo đơn vị đào tạo (5.1.1, 5.3.10)

SOP 5.1.1: đào tạo ban đầu gồm ba phần do ba đơn vị dạy (HCNS, QA, đơn vị liên quan). Điều kiện giảng viên trong mục 5.1 không buộc giảng viên phải thuộc đơn vị đó; điều kiện là đã được đào tạo GMP và chuyên môn, và là người soạn, kiểm hay duyệt tài liệu, hoặc là trưởng bộ phận hay giám sát viên.

| # | Việc | Phương án đề xuất |
|---|---|---|
| 4.1 | Danh sách chọn giảng viên của một buổi có đơn vị | ★ **Gợi ý, không chặn:** người thuộc phòng của đơn vị đó lên đầu danh sách, có nhãn "Thuộc đơn vị"; vẫn chọn được người khác (điều kiện giảng viên TR-19 vẫn kiểm như cũ). Phương án khác: chỉ cho chọn người thuộc phòng của đơn vị (chặt hơn SOP). |
| 4.2 | Lọc theo đơn vị trên màn hình | ★ Thêm bộ lọc "Đơn vị đào tạo" (HCNS / QA / Đơn vị liên quan / Chưa gán) ở danh sách Training Matrix (dòng) và Training Activities (buổi), lọc ở server. |
| 4.3 | Hai thiết lập của hồ sơ cá nhân (5.3.10) chưa có trên màn hình | ★ Thêm vào Training Properties: "Tháng nhắc QA in hồ sơ năm" (1–12) và "Gửi hồ sơ cho trưởng bộ phận" (bật/tắt). Lưu có Audit Trail. |
| 4.4 | Chưa có màn hình liệt kê các lần gửi hồ sơ | ★ Thêm tab "Lần gửi hồ sơ" trong Training Records: người, trưởng bộ phận nhận, thời điểm, kết quả gửi, lần in; lọc, tìm và phân trang ở server. |

- [ ] Làm cả 4.1–4.4 theo ★  - [ ] Chỉ làm: ______

## 5. Trưởng bộ phận bị "Access Denied" ở tab Audit của một dòng đánh giá tác động

**Nguyên nhân (đã tra code):** tab Audit của màn Document Impact Assessment Details hỏi Audit Trail của **cả tài liệu** (`entityType="DOCUMENT"`, `entityId=documentId`). Server kiểm quyền xem tài liệu đó theo phạm vi xem của Document Control. Trưởng bộ phận mở được dòng đánh giá (màn Training), nhưng có thể không được xem tài liệu, nên bị từ chối. Nếu được xem, họ lại thấy toàn bộ lịch sử tài liệu, nhiều hơn mức cần.

| | Phương án | Được | Mất |
|---|---|---|---|
| ★ A | **API riêng cho tab Audit của dòng:** ai mở được dòng thì xem được. Chỉ trả về các bản ghi của dòng đó: đánh giá tác động, danh sách gửi Document Control và thông báo của phòng đó. | Đúng quy tắc "tab đi theo quyền mở màn hình" (2026-11-07); không lộ phần còn lại của tài liệu; giữ được các bản ghi cũ | Thêm một API |
| B | Từ nay ghi Audit Trail theo loại riêng `TRAINING_DOCUMENT_IMPACT_LINE` | Gọn về lâu dài | Các bản ghi đã có (ghi theo DOCUMENT) không hiện ở tab |
| C | Cho trưởng bộ phận xem Audit Trail của tài liệu | Ít việc nhất | Lộ lịch sử tài liệu mà họ không được xem, trái phạm vi xem của Document Control |

- [ ] A ★  - [ ] B  - [ ] C

## 6. Trạng thái Notified đã khoá nhưng vẫn trả lỗi 403

**Hiện nay:** sửa hoạt động khi đã Notified bị engine phân quyền từ chối với mã `TRAINING_ACTIVITY_INVALID_STATE`, nhưng HTTP là **403** (nghĩa là "không có quyền"). Trong khi đó, lỗi cùng loại "danh sách đã khoá" lại trả **409** (`TRAINING_LIST_LOCKED`). Vì vậy màn hình hoặc API client có thể báo nhầm "bạn không có quyền".

| | Phương án |
|---|---|
| ★ A | Khi mã từ chối là `…_INVALID_STATE`, trả **409 Conflict** kèm câu "Hoạt động đã thông báo; bấm Edit Content để sửa" (có tiếng Việt). Các lý do quyền khác vẫn là 403. Chỉ áp dụng cho từ chối vì trạng thái. Phần dùng chung của engine (`ShadowGuard`) sẽ chạy phân tích ảnh hưởng GitNexus trước khi sửa, và có test cho cả 403 lẫn 409. |
| B | Giữ 403, chỉ sửa câu báo trên màn hình |

- [ ] A ★  - [ ] B

## 7. S5: ai duyệt nội dung đào tạo, và hệ thống bắt buộc đến mức nào

**SOP tự mâu thuẫn:**
- 5.3.5: "Trưởng đơn vị liên quan và **Trưởng phòng QA** xem xét và phê duyệt."
- Sơ đồ mục 5.2 ghi "Departments, **QM**".
- Mục 3: QM duyệt **Yêu cầu đào tạo** (APD.0118); không nói QM duyệt nội dung.

**Hiện nay** (DEC-TRAINING-2026-11-23-13): người tổ chức chọn tự do hai người duyệt có quyền `training.content.approve`. Màn hình chỉ **nhắc** (không chặn) khi hai người đó không phải trưởng đơn vị liên quan cộng **QM**. Lưu ý: lời nhắc này theo sơ đồ, chưa theo lời văn 5.3.5.

| | Phương án | Hệ quả |
|---|---|---|
| ★ A | **Theo lời văn 5.3.5:** nhắc khi cặp người duyệt không phải trưởng đơn vị liên quan cộng **trưởng phòng QA** (trưởng của phòng QA đã chọn trong Training Properties). Vẫn chỉ nhắc, ghi Audit Trail. QA sửa sơ đồ cho khớp. | Khớp lời văn SOP; không cần ai giữ quyền QM; dùng phòng QA đã có trong Training Properties |
| B | Như A nhưng **chặn**: không lưu được nếu cặp sai | Chặt nhất; kẹt khi trưởng phòng vắng (SOP không có người thay) |
| C | Giữ như hiện nay (nhắc theo QM) | Không làm gì; vẫn lệch lời văn 5.3.5 |
| D | Chấp nhận trưởng phòng QA **hoặc** QM, chỉ nhắc | Mềm nhất; hợp nếu QA định sửa SOP theo hướng nào chưa rõ |

- [ ] A ★  - [ ] B  - [ ] C  - [ ] D

---

## Thứ tự làm đề xuất (sau khi bạn tick)

1. Mục 6 và mục 5: lỗi nhỏ, rõ ràng.
2. Mục 2, rồi mục 3: buổi học.
3. Mục 7: lời nhắc người duyệt.
4. Mục 4: theo đơn vị.

Mỗi mục: chạy phân tích ảnh hưởng GitNexus trước khi sửa; một mục trong Decision Log; test âm tính (sai trạng thái, không có quyền, hai người làm cùng lúc); kiểm trên DEV bằng script và ảnh chụp; câu tiếng Việt theo từ của SOP.
