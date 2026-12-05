# SOP.0003 v3.0.0 (bản nháp): đề nghị sửa để khớp các quyết định đã chốt

**Gửi:** QA, người soạn SOP.0003 v3.0.0.
**Ngày:** 2026-12-04.
**Căn cứ:** bản nháp `docs/training_docs/draft/SOP.0003_v3.0.0_DRAFT.docx`, SOP.0003.02 đang hiệu lực, và Decision Log (DEC-TRAINING-2026-11-23-10 đến -13, DEC-TRAINING-2026-12-04-01 và -02, cùng các quyết định ngày 2026-12-04 ghi bên dưới).

Tài liệu này chỉ đề nghị câu chữ. Nó không phải là phê duyệt GMP. QA quyết định có đưa vào SOP hay không.

## 1. Các mâu thuẫn S1 đến S5 của bản 02: bản nháp v3 đã xử lý tới đâu

| # | Mâu thuẫn trong SOP.0003.02 | Bản nháp v3.0.0 | Còn phải làm |
|---|---|---|---|
| S1 | 5.1: tiếng Việt ghi người ký "được xem là lần đào tạo ban đầu"; tiếng Anh ghi người ký "shall give initial training" | 5.1: "Người ký tên trên tài liệu được xem là đã đào tạo ban đầu về tài liệu đó" / "regarded as having given the initial training" | Câu tiếng Việt vẫn có thể hiểu hai nghĩa (đã *được* đào tạo hay đã *đào tạo cho người khác*). Đề nghị viết: "Người ký tên trên tài liệu được xem là đã thực hiện đào tạo ban đầu về tài liệu đó (người ký không cần học lại tài liệu đó)." |
| S2 | 5.1.2: trưởng bộ phận xác nhận tự đọc; 5.3.7: nhân viên ký APD.0108 | 5.4.7: nhân viên ký điện tử, trưởng bộ phận xác nhận cả danh sách | Đã khớp. |
| S3 | 5.1.4: chỉ người vắng có hậu tố mã bù; người không đạt chưa nói | 5.2: hậu tố a, b, c cho người vắng. 5.4.7: người không đạt học lại, kết quả ghi thành lượt đánh giá thứ hai, thứ ba (không cấp mã mới) | Đã khớp. |
| S4 | 5.3.3: QA tổ chức đào tạo ban đầu; mục 3: trưởng đơn vị thực hiện đào tạo ban đầu | 5.4.3: QA tổ chức. Mục 3: trưởng đơn vị thực hiện phần chuyên môn | Đã khớp: QA tổ chức; HCNS, QA và trưởng đơn vị dạy phần của mình theo bảng 5.1.1. |
| S5 | 5.3.5: "Trưởng đơn vị liên quan và Trưởng phòng QA"; lưu đồ 5.2 ghi QM | 5.4.5 không nói ai duyệt nội dung | **Còn thiếu.** Xem mục 2.1. |

## 2. Những chỗ bản nháp v3 đã cũ so với các quyết định đã chốt

### 2.1 Ai duyệt nội dung đào tạo (5.4.5)

Quyết định của chủ dự án:
- DEC-TRAINING-2026-11-23-10: bỏ bước soát xét; nội dung do hai người lần lượt phê duyệt.
- DEC-TRAINING-2026-12-04-02: luôn hai người khác nhau. Khi QA tự tổ chức, trưởng phòng QA/QM cùng một người đủ điều kiện khác được coi là đúng.

| Bản nháp đang viết | Đề nghị viết |
|---|---|
| "Nội dung, bài kiểm tra và đáp án được soát xét và phê duyệt bằng chữ ký điện tử trước khi thông báo; sau khi gửi soát xét thì không sửa được. Chỉ người tổ chức, người soát xét và người duyệt thấy đáp án." | "Nội dung, bài kiểm tra và đáp án được hai người khác nhau lần lượt phê duyệt bằng chữ ký điện tử trước khi thông báo: trưởng đơn vị liên quan và trưởng phòng QA (hoặc QM). Người tổ chức chọn hai người và thứ tự duyệt. Khi trưởng đơn vị liên quan cũng là trưởng phòng QA hoặc QM, người thứ hai là một người khác có quyền duyệt nội dung đào tạo. Sau khi gửi duyệt thì không sửa được nội dung. Chỉ người tổ chức và hai người duyệt thấy đáp án." |

Cũng nên sửa luôn lưu đồ 5.2 cho khớp: "Departments, QM" thành "Trưởng đơn vị liên quan, Trưởng phòng QA/QM".

### 2.2 Thêm buổi sau khi danh sách đã xác nhận (5.4.4)

Quyết định của chủ dự án (DEC-TRAINING-2026-12-04-01, điểm 2).

| Bản nháp đang viết | Đề nghị viết |
|---|---|
| "Từ lúc xác nhận, danh sách không được thêm người." | "Từ lúc xác nhận, danh sách không được thêm người. Nếu trước khi thông báo cần thêm một buổi đào tạo, danh sách được mở lại (xác nhận cũ được thay thế, không xoá, có Audit Trail); người lập danh sách bổ sung người của buổi mới rồi xác nhận lại bằng chữ ký điện tử." |

### 2.3 Một buổi lặp lại vào nhiều ngày (5.2 hoặc 5.4.3)

Quyết định của chủ dự án (DEC-TRAINING-2026-12-04-01, điểm 3). Căn cứ là định nghĩa "Mã đào tạo" của bản 02: "Một mã đào tạo có thể bao gồm một hoặc nhiều session."

Đề nghị thêm câu: "Một buổi có thể được lặp lại vào nhiều ngày trong cùng một mã đào tạo, mỗi ngày là một buổi riêng có cùng chủ đề, giảng viên, tài liệu và bài kiểm tra; danh sách người học của mỗi buổi được lập riêng."

### 2.4 Ai được xem một hoạt động đào tạo (mục 3 hoặc 5.3)

Quyết định của chủ dự án ngày 2026-12-04 (điểm 1A). Có hai cách để xem một hoạt động:
- Người được cấp quyền xem, theo một trong hai mức trong hồ sơ truy cập: phòng ban của mình, hoặc tất cả phòng ban (ví dụ ban lãnh đạo, DCO, quản trị).
- Người có tên trong luồng của hoạt động đó: giảng viên, người duyệt nội dung, người lập danh sách. Những người này xem được hoạt động mà không cần quyền xem.

Đề nghị thêm câu: "Giảng viên, người duyệt nội dung và người lập danh sách xem được hoạt động mình tham gia để thực hiện phần việc của mình. Người khác xem theo quyền được cấp (phòng ban của mình hoặc toàn nhà máy)."

### 2.5 Người vắng mặt chưa được đào tạo bổ sung (5.4.7)

Quyết định của chủ dự án ngày 2026-12-04 (điểm 4A). Căn cứ: 5.1 của bản 02, "Trưởng đơn vị đảm bảo rằng nhân viên được đào tạo phù hợp với công việc của họ trước khi giao cho họ các hoạt động độc lập."

Đề nghị thêm vào sau câu về người vắng mặt: "Khi người vắng mặt chưa có tên trong đợt đào tạo bổ sung sau số ngày quy định, hệ thống nhắc hằng tuần người tổ chức và trưởng đơn vị của người đó. Trưởng đơn vị quyết định công việc người đó được làm cho đến khi được đào tạo bổ sung. Hệ thống không tự tạm ngừng công việc của người vắng mặt."

### 2.6 Những việc phần mềm đã làm mà SOP chưa mô tả (nhắc lại từ GAP-TR-007)

Nếu QA muốn SOP mô tả đúng cách làm thực tế, các điểm sau cần được viết vào SOP:
- chữ ký điện tử ở từng bước;
- trạng thái Pending Approval;
- khoá nội dung sau khi thông báo;
- bước Start Training;
- tạm ngừng việc khi không đạt chỉ là cờ báo, không chặn (D-12).

## 3. Không đổi

- Ngưỡng đạt 70%.
- Hậu tố mã bù.
- Hạn 7 ngày làm việc gửi kết quả cho QA.
- Gửi danh sách cho QA ngay trong ngày đối với tài liệu mới hoặc nâng phiên bản.

Các điểm trên giữ như bản nháp.
