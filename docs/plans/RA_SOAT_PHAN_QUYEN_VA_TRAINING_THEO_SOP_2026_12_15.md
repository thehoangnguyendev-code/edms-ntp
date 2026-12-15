# Rà soát phân quyền và Training Management theo SOP, FRM, APD

Ngày 15/12/2026. Phần rà soát chỉ đọc.

Cập nhật cùng ngày theo quyết định của chủ dự án:

- **APD.0116 không còn phù hợp và không áp dụng.** Bỏ qua C2, C3, C4, C5 (các điểm so với APD.0116) và mục 5.1. Phần phân quyền tính sau.
- **A1, A2, A3 đã làm trên DEV** (bản ghi TRAINING-SOP-ALIGNMENT-2026-12-15), chưa commit, chưa thử trên màn hình.

## 0. Cách đọc

| Nhãn | Nghĩa |
| --- | --- |
| [TL] | Đọc trong tài liệu |
| [Code] | Chỉ đọc code, chưa chạy |
| [DB] | Đã tra cơ sở dữ liệu DEV (chỉ đọc) |
| [SL] | Suy luận |

Lần này **không mục nào được chạy thử trên màn hình**.

Tài liệu đối chiếu: SOP.0003 v2.0.0 (hiệu lực 19/10/2026), SOP.0001 v2.0.0, APD.0009, 0011, 0014, 0024, 0108, 0117, 0118, FRM.0007, FRM.0044, kế hoạch Training 27/11, GAP-TR-008, Decision Log tháng 12, artifact "Kế hoạch phân quyền EQMS".

## 1. Kết luận

Chưa thể nói phần mềm đã làm đúng toàn bộ theo tài liệu. Các phần lõi của đào tạo phần lớn khớp (mục 6). Phần còn lại gồm 3 loại: chỗ lệch sửa được ngay (mục 2), chỗ phần mềm đang nới hơn SOP (mục 3), và chỗ tài liệu tự mâu thuẫn hoặc trái quyết định trước (mục 4).

## 2. Lệch rõ, sửa được ngay

| # | Tài liệu yêu cầu | Phần mềm hiện tại | Nhãn | Đề xuất |
| --- | --- | --- | --- | --- |
| A1 | SOP.0003 5.3.2: yêu cầu đào tạo hàng năm có GMP chung; toàn vẹn dữ liệu và kỹ thuật vô trùng; **xu hướng lỗi** (đánh giá, khiếu nại, OOS, CAPA, quan sát tại xưởng) | DEV có 3 nội dung, thiếu "xu hướng lỗi". Câu giải thích trong hộp thoại viết cứng 3 tên | [DB] [Code] | Thêm nội dung thứ tư; sửa câu giải thích để không liệt kê cứng |
| A2 | 5.3.6: tài liệu ban hành lần đầu (version 01) do đơn vị soạn thảo đào tạo cho đơn vị mình và đơn vị liên quan | Giảng viên đề xuất là trưởng của từng đơn vị (sửa tay được) | [Code] | Với version 01, đề xuất trưởng đơn vị soạn thảo |
| A3 | 5.3.1: đổi bản mô tả công việc thì phải cập nhật ma trận | Không có nhắc việc; phải tự nhớ | [Code] | Nhắc trưởng đơn vị một lần khi mô tả công việc đổi |

## 3. Phần mềm đang nới hơn SOP: cần bạn quyết chặn hay chỉ nhắc

Trước đây bạn đã quyết "SOP là mặc định, không phải khóa; giữ giới hạn cứng ALCOA+". Yêu cầu mới "phải thực hiện đúng như thế" có thể thay đổi điều đó, nên cần bạn xác nhận từng dòng.

| # | SOP.0003 | Phần mềm hiện tại | Nhãn |
| --- | --- | --- | --- |
| B1 | 5.1: giảng viên được đào tạo GMP, **và** nắm đủ nội dung, **và** là người soạn/kiểm tra/phê duyệt hoặc trưởng bộ phận, giám sát đã được đào tạo | Cần GMP, rồi chỉ cần một trong: đã được đào tạo, có tham gia tài liệu, hoặc có quyền giảng viên. Có đường phê duyệt ngoại lệ | [Code] |
| B2 | 5.3.8: giao việc khi nhân viên **hoàn thành tất cả** nội dung ma trận | Chặn khi còn thiếu, nhưng cho phép ngoại lệ được duyệt | [Code] |
| B3 | 5.3.7: không đạt lần đầu thì **tạm ngừng việc** | Chỉ là cờ đánh dấu | [TL] GAP-TR-008 |
| B4 | 5.3.5: nội dung đào tạo do đơn vị liên quan và Trưởng phòng QA phê duyệt | Bắt 2 người là trưởng đơn vị có quyền; đúng chức danh hay không chỉ cảnh báo | [Code] |
| B5 | 5.3.2: nội dung bắt buộc của yêu cầu hàng năm | Chỉ nhắc khi thiếu; gửi và phê duyệt vẫn được; lời nhắc mất sau khi có hiệu lực. So khớp bằng từ khóa trong tên chủ đề | [Code] |
| B6 | 5.1.2: hình thức tự đọc chỉ áp dụng cho một số loại nội dung | Chưa thấy chỗ kiểm loại nội dung | [Code] |

## 4. Tài liệu mâu thuẫn nhau hoặc trái quyết định trước: cần QA trả lời

| # | Vấn đề |
| --- | --- |
| C1 | Phê duyệt nội dung đào tạo: lưu đồ 5.2 ghi "các bộ phận, QM"; mục 5.3.5 ghi "Trưởng phòng QA". |
| C6 | APD.0011 ghi ma trận đào tạo phải được tạo trong EDMS như tài liệu loại TRN, phụ loại Training matrix. Phần mềm quản ma trận ở module riêng. Ngày 14/12 ghi "chưa quyết". |
| C7 | SOP.0003 5.3.3 nói QA tổ chức đào tạo định kỳ; 5.3.6 nói Trưởng đơn vị đào tạo cho đơn vị mình. Đọc khớp được: QA cấp mã và tổ chức, Trưởng đơn vị đứng lớp. Phần mềm đang theo cách đọc này [SL]. QA xác nhận. |
| C8 | Bản nháp SOP.0003 v3.0.0 chưa hiệu lực. Rà soát này theo v2.0.0. |

## 5. Phân quyền

### 5.1 Quyền đào tạo chưa có người giữ trên DEV [DB]

| Quyền | Số người |
| --- | --- |
| training.quality_manager | 0 |
| training.trainer.qualified | 0 |
| training.attendance.receive | 0 |
| training.senior_status.view | 1 (TRN_QA_MANAGER; AP_QA_MANAGER không có) |

Các profile AP_QM, AP_TR_HEAD, AP_TR_COORD, AP_QA_TRAINING, AP_TR_TRAINER, AP_PRODUCTION_MANAGER chưa gán cho ai. SOP quy định người phê duyệt theo chức danh (QM phê duyệt yêu cầu, Trưởng phòng QA phê duyệt ma trận); phần mềm quyết bằng quyền, nên đúng hay sai phụ thuộc việc gán.

### 5.2 Artifact "Kế hoạch phân quyền EQMS" đã cũ

- Mục 11, 12 nói yêu cầu đào tạo chỉ có một bước duyệt, ô "QA manager rà soát" trên APD.0118 in trống và đề xuất sửa SOP. Hiện đã trở lại hai bước (V1001).
- Danh sách 3 cặp quyền chặn đã đổi. Trên DEV đang chặn: quản lý/phê duyệt định nghĩa báo cáo, quản lý/phê duyệt ma trận đào tạo, nhập/xác minh hồ sơ giấy.
- Phụ lục A, B là ảnh chụp ngày 09/12.

## 6. Đã thấy khớp

| Nội dung | Nhãn |
| --- | --- |
| Mã đào tạo TRN/đơn vị/năm-số, hậu tố a, b, c khi đào tạo bổ sung | [Code] |
| Đào tạo ban đầu, định kỳ: cần quyền cấp mã của QA | [Code] |
| Hoãn lịch giữ mã, ghi lý do | [Code] |
| Đạt từ 70%; 10 ngày cho tài liệu; hạn 31/12; vắng 6 tháng; lưu 10 năm (tham số) | [DB] |
| Vắng mặt: nhắc hàng tuần người tổ chức và trưởng đơn vị | [Code] |
| Nhắc gửi danh sách cho QA trong ngày; kết quả trong 7 ngày làm việc | [Code] [DB] |
| Ngày hiệu lực tính theo ngày hoàn thành đào tạo, hoặc ngày phê duyệt nếu không đào tạo | [Code] [DB] |
| Ma trận quản lý cấp cao do QA lập | [TL] [DB] |
| Gửi hồ sơ cá nhân cho trưởng đơn vị; nhắc in hàng năm | [Code] |
| Bản giao việc có đủ mục, trưởng đơn vị ký, nhân viên nhận | [Code] |
| APD.0011, 0014, 0024, 0108, 0117, 0118 có đủ chỗ điền trong mẫu (APD.0009 chưa làm mẫu) | [Code] |
| FRM.0044 và FRM.0007 giữ trên giấy theo quyết định D-FRM-1, D-FRM-2 | [TL] |

## 7. Chưa kiểm

- Chạy thử trên màn hình bất kỳ luồng nào.
- Bản in thật của các APD, và mẫu nào đang bật trên DEV.
- 5.3.1: đánh giá tác động và cập nhật ma trận khi ban hành tài liệu cấp 1-3.
- 5.3.4: danh sách lớp có gồm người đang nghỉ dài ngày.
- 5.3.11: chuyển bộ phận và chuyển cơ sở.
- Nhắc việc hạn lập yêu cầu đào tạo sau rà soát định kỳ (cuối tháng), và bản sao yêu cầu gửi đơn vị.
- Cột của sổ FRM.0044 trong màn hình xem mã.
- Hai artifact "Plan Training Management" và "SDS Training Management".

## 8. Thứ tự đề xuất

1. Làm A1, A2, A3 (đã làm trên DEV).
2. Bạn và QA trả lời mục 3 và 4.
3. Sửa theo câu trả lời, mỗi thay đổi một bản ghi thay đổi, có test.
4. Gán quyền cho các profile theo chức danh (tính sau; cần chữ ký điện tử của Admin).
5. Chạy thử trọn luồng trên bản sao DEV theo từng vai trò.
6. Cập nhật artifact phân quyền.
