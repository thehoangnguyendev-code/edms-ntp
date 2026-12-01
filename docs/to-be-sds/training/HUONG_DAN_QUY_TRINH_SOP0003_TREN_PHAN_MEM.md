# Quy trình đào tạo SOP.0003 và các bước làm trên phần mềm hiện tại

Viết cho: chủ sở hữu quy trình (QA), người chưa quen màn hình Quản lý Đào tạo.
Ngày: 2026-11-30. Ảnh chụp từ môi trường DEV bằng tài khoản `admin` (Quản lý QA, có toàn bộ quyền Đào tạo), tiếng Việt. Ảnh nằm trong thư mục `huong-dan-sop0003/img/`.

**Cách đọc:** mỗi bước có 5 phần: SOP nói gì, **ai** làm, **ở đâu** (đường dẫn menu), **làm thế nào**, và ghi chú nếu phần mềm khác SOP.
Mức kiểm chứng: ảnh chụp thật từ DEV; tên nút lấy từ giao diện và bản dịch; chuỗi bước đã có kịch bản API kiểm thử ở các đợt trước (UAT 2026-10-31, chạy thử 2026-11-24). Trong lần này tôi **không** thao tác tạo dữ liệu mới, chỉ mở màn hình và hộp thoại. Bảng "ai làm" dựa trên bảng quyền ở `TRAINING-ACCESS-MAPPING.md` (bản nháp chờ QA duyệt): phần mềm không kiểm tên chức danh, chỉ kiểm **quyền** của người đó.

---

## 0. Bản đồ một trang

Menu: **Quản lý Đào tạo** gồm bốn nhóm.

| Nhóm menu | Màn hình |
| --- | --- |
| Đào tạo của tôi | Nhiệm vụ của tôi, Hồ sơ của tôi (dành cho nhân viên) |
| Chương trình Đào tạo | Đánh giá tác động Tài liệu, Ma trận Đào tạo, Yêu cầu Đào tạo, Hoạt động Đào tạo, Thư viện Bài kiểm tra Đào tạo |
| Năng lực Nhân sự | Phân công Công việc, Rà soát Đào tạo, Chữ ký mẫu |
| Hồ sơ Đào tạo & Tuân thủ | Hồ sơ Đào tạo, Tuân thủ Đào tạo, Sổ theo dõi cấp Mã Đào tạo, Xuất Hồ sơ Đào tạo |

Thứ tự menu "Chương trình Đào tạo" đi theo thứ tự SOP: đánh giá tác động, ma trận, yêu cầu, hoạt động.

| # | Bước SOP | Ai | Ở đâu | Việc chính |
| --- | --- | --- | --- | --- |
| 1 | 5.3.1 Lập ma trận | Trưởng đơn vị (soạn), người rà soát, người duyệt | Chương trình Đào tạo > Ma trận Đào tạo | Tạo ma trận bộ phận, tick vị trí cho từng SOP, gửi rà soát, duyệt, có hiệu lực |
| 2 | 5.3.1 Cập nhật khi có tài liệu mới | Bộ phận chịu trách nhiệm tài liệu và bộ phận liên quan | Chương trình Đào tạo > Đánh giá tác động Tài liệu | Đánh giá tài liệu có cần đào tạo không, vị trí nào, rồi cập nhật ma trận |
| 3 | 5.1.3 Tài liệu được phê duyệt | Kiểm soát Tài liệu | Kiểm soát Tài liệu > Phiên bản Tài liệu > Bản sửa đổi, trạng thái Chờ đào tạo | Hệ thống tự mở hoạt động đào tạo cho tài liệu, hạn 10 ngày |
| 4 | 5.3.2 Yêu cầu đào tạo | QA | Chương trình Đào tạo > Yêu cầu Đào tạo | Lập yêu cầu hằng năm hoặc theo rà soát tài liệu, QM duyệt |
| 5 | 5.3.3 Cấp mã đào tạo | Đơn vị tổ chức (QA cho ban đầu và định kỳ) | Chương trình Đào tạo > Hoạt động Đào tạo > Hoạt động Đào tạo mới | Mã TRN/bộ phận/năm-số tự cấp; thêm buổi đào tạo |
| 6 | 5.3.4 Danh sách tham gia | Đơn vị tổ chức với đơn vị liên quan | Hoạt động Đào tạo > tab Người Tham Gia | Thêm người theo ma trận, xác nhận danh sách |
| 7 | 5.3.5 Nội dung đào tạo | Giảng viên soạn; hai người phê duyệt | Hoạt động Đào tạo > tab Tài Liệu Đào Tạo, Đánh Giá | Đính kèm tài liệu, chọn bài kiểm tra, gửi phê duyệt |
| 8 | 5.3.6 Thực hiện | Đơn vị tổ chức, giảng viên | Hoạt động Đào tạo > Thông báo, Bắt đầu, Không gian làm việc | Thông báo, điểm danh, gửi danh sách tham dự cho QA |
| 9 | 5.3.7 Đánh giá | Giảng viên; nhân viên (tự đọc) | Không gian làm việc; Đào tạo của tôi | Ghi kết quả, đạt 70%, đào tạo lại, người vắng |
| 10 | 5.3.7 / 5.3.10 QA hoàn tất | QA / Kiểm soát Tài liệu | Hoạt động Đào tạo > Xác nhận hoàn thành | Hồ sơ cá nhân được cập nhật, bản sửa đổi sang Sẵn sàng xuất bản |
| 11 | 5.3.8 Bản giao việc | Trưởng đơn vị | Năng lực Nhân sự > Phân công Công việc | Giao việc khi đã học đủ ma trận của vị trí |
| 12 | 5.3.9 Chữ ký mẫu | Đơn vị, QA | Năng lực Nhân sự > Chữ ký mẫu | Giữ bản scan chữ ký mẫu |
| 13 | 5.3.10 Hồ sơ cá nhân | QA | Hồ sơ Đào tạo & Tuân thủ > Hồ sơ Đào tạo, Xuất Hồ sơ | Xem, xuất APD.0014, gửi trưởng đơn vị, in hằng năm |
| 14 | 5.3.11 Chuyển vị trí, người mới | QA, trưởng đơn vị | Năng lực Nhân sự > Rà soát Đào tạo | Cảnh báo người mới hoặc chuyển bộ phận, mở lớp đào tạo ban đầu |

---

## Bước 1. Lập ma trận đào tạo (SOP 5.3.1)

- **SOP nói:** trưởng đơn vị lập ma trận cho các vị trí trong phòng ban theo APD.0011 rồi trình các cấp duyệt; vị trí quản lý cấp cao do QA lập.
- **Ai:** người có quyền *quản lý ma trận* (trưởng đơn vị hoặc người được phân công) soạn; một người khác rà soát; một người nữa duyệt. Ba người phải khác nhau. Cột vị trí quản lý cấp cao chỉ người của Quản trị Đào tạo (QA) sửa được.
- **Ở đâu:** Quản lý Đào tạo > Chương trình Đào tạo > **Ma trận Đào tạo**.
- **Làm thế nào:**
  1. Bấm **Ma trận mới**, chọn bộ phận, tạo. Mỗi bộ phận có một ma trận; bản 1 là *Bản nháp*.
  2. Ở tab **Ma Trận**: **Thêm chủ đề đào tạo** hoặc **Thêm SOP**; tick các vị trí cần học; chọn cột **Đào tạo hằng năm bắt buộc** (Có/Không), đơn vị đào tạo của dòng (HCNS, QA, đơn vị).
  3. **Lưu** (bản sửa từ bản 2 trở đi phải ghi "Điều gì đã thay đổi").
  4. **Gửi rà soát**: người rà soát ký; rồi chọn người duyệt, người duyệt ký. Thanh trạng thái: Bản nháp, Chờ rà soát, Chờ phê duyệt, Hiệu lực.
  5. Muốn sửa ma trận đã hiệu lực: **Nâng cấp Bản sửa đổi** (tạo bản nháp mới). **Xuất** tạo tệp APD.0011.
- **Ghi chú:** SOP nói ma trận có ba nhóm (chung cả nhà máy, chung bộ phận, theo vị trí). Trên ảnh 03, nhóm đầu tiên là "Đào tạo chung của toàn nhà máy" với cột **Tất cả nhân viên**. Nút **Tạo danh sách chung toàn nhà máy** (ảnh 02) là cơ chế riêng thêm sau này, xem `KE_HOACH_THIET_KE_LAI_MA_TRAN_DAO_TAO_2026_11_30.md`.

![Danh sách ma trận](huong-dan-sop0003/img/02-matrix-list.png)
*Ảnh 02. Danh sách ma trận (TM-FACTORY là danh sách chung; các dòng còn lại là ma trận từng bộ phận).*

![Hộp thoại tạo ma trận](huong-dan-sop0003/img/29-new-matrix-dialog.png)
*Ảnh 29. Hộp thoại "Ma trận mới".*

![Một ma trận](huong-dan-sop0003/img/03-matrix-version.png)
*Ảnh 03. Một ma trận đã hiệu lực: thanh trạng thái, ba tab, dải vàng báo có tài liệu đang chờ cập nhật ma trận (có liên kết sang Đánh giá tác động), lưới SOP theo vị trí.*

---

## Bước 2. Cập nhật ma trận khi có tài liệu mới (SOP 5.3.1)

- **SOP nói:** khi ban hành tài liệu cấp 1, 2, 3, bộ phận chịu trách nhiệm tài liệu và bộ phận liên quan đánh giá tác động đào tạo, xác định vị trí cần học và cập nhật ma trận **trước** khi lập yêu cầu đào tạo.
- **Ai:** người có quyền đánh giá tác động của bộ phận (trưởng bộ phận). Hệ thống gửi e-mail cho trưởng bộ phận khi có tài liệu chờ.
- **Ở đâu:** Chương trình Đào tạo > **Đánh giá tác động Tài liệu** (số trong ngoặc là số tài liệu đang chờ).
- **Làm thế nào:** lọc theo bộ phận và "Việc cần làm"; ở cuối dòng bấm dấu ba chấm, chọn **Đánh giá tác động**; ghi một trong ba kết quả: cần cập nhật ma trận, ma trận đã bao phủ, không cần đào tạo. Nếu cần cập nhật, mở ma trận của bộ phận và sửa như bước 1.
- **Ghi chú:** SOP nói tài liệu cấp 4 thường không cần đào tạo; phần mềm chưa lọc hay cảnh báo theo cấp (xem kế hoạch thiết kế lại, P9).

![Đánh giá tác động](huong-dan-sop0003/img/01-impact-assessment.png)
*Ảnh 01. Danh sách tài liệu chờ đánh giá tác động.*

![Menu dòng](huong-dan-sop0003/img/47-impact-row-menu.png)
*Ảnh 47. Menu của dòng: "Đánh giá tác động".*

---

## Bước 3. Tài liệu được phê duyệt thì mở đào tạo (SOP 5.1.3, 5.3.6)

- **SOP nói:** tài liệu mới hoặc nâng phiên bản nên đào tạo xong trong 10 ngày kể từ ngày phê duyệt; phòng soạn thảo đào tạo ở lần ban hành đầu.
- **Ai:** Kiểm soát Tài liệu theo dõi; việc đào tạo do đơn vị tổ chức làm.
- **Ở đâu:** Kiểm soát Tài liệu > Phiên bản Tài liệu > mở bản sửa đổi ở trạng thái **Chờ đào tạo**; tab **Thông Tin Đào Tạo** và **Danh Sách Phân Phối**.
- **Làm thế nào:** khi bản sửa đổi được phê duyệt, hệ thống tự mở một **hoạt động đào tạo** cho tài liệu, loại "Đào tạo đột xuất", lý do "SOP mới", ngày đến hạn là 10 ngày sau phê duyệt (ảnh 21). Bản sửa đổi chỉ sang **Sẵn sàng xuất bản** khi QA xác nhận hoàn thành đào tạo (bước 10).

![Bản sửa đổi chờ đào tạo](huong-dan-sop0003/img/40-revision-training.png)
*Ảnh 40. Bản sửa đổi ở trạng thái Chờ đào tạo.*

---

## Bước 4. Yêu cầu đào tạo (SOP 5.3.2)

- **SOP nói:** QA lập yêu cầu theo APD.0118 cho đào tạo định kỳ hằng năm và sau rà soát tài liệu; yêu cầu năm sau lập và duyệt trước 31/12; QM duyệt; có ba nội dung bắt buộc hằng năm.
- **Ai:** người có quyền soạn yêu cầu (QA), người rà soát, người duyệt (QM).
- **Ở đâu:** Chương trình Đào tạo > **Yêu cầu Đào tạo**.
- **Làm thế nào:** bấm **Yêu cầu mới**; chọn **Năm** và **Loại** (hằng năm, hoặc theo rà soát định kỳ tài liệu); có ô tick **Một yêu cầu đào tạo cho toàn nhà máy**; **Tạo bản nháp**. Hệ thống gợi ý dòng từ các dòng "hằng năm" của ma trận. Nút **Nội dung bắt buộc** hiện ba nội dung bắt buộc của SOP. Sau đó gửi rà soát, duyệt có ký.

![Yêu cầu đào tạo](huong-dan-sop0003/img/04-requirements.png)
*Ảnh 04. Danh sách yêu cầu (loại Annual và SOP periodic review).*

![Hộp thoại](huong-dan-sop0003/img/28-new-requirement-dialog.png)
*Ảnh 28. Hộp thoại "Yêu cầu Đào tạo mới".*

---

## Bước 5. Cấp mã đào tạo và mở hoạt động (SOP 5.1.4, 5.3.3)

- **SOP nói:** trước mỗi hoạt động phải cấp mã TRN/DC/YY-XXX; ban đầu và định kỳ do QA cấp mã và tổ chức; đột xuất và bên ngoài do bộ phận phát sinh nhu cầu; một mã có thể có nhiều buổi; dời lịch giữ mã cũ.
- **Ai:** người tổ chức đào tạo (quyền cấp mã và tổ chức hoạt động).
- **Ở đâu:** Chương trình Đào tạo > **Hoạt động Đào tạo** > **Hoạt động Đào tạo mới**. Sổ mã: Hồ sơ Đào tạo & Tuân thủ > **Sổ theo dõi cấp Mã Đào tạo**.
- **Làm thế nào:** chọn **Loại** (đột xuất, ban đầu, định kỳ, bên ngoài...), **Lý do**, **Ngày đến hạn**, bấm **Thêm buổi đào tạo** (hoặc **Tạo theo Mẫu của SOP**), nhập **Mô tả**, **Lưu và tiếp tục**. Mã tự cấp sau khi lưu.

![Hoạt động mới](huong-dan-sop0003/img/41-new-activity.png)
*Ảnh 41. Tạo hoạt động đào tạo (mã "Tự động tạo sau khi lưu").*

![Danh sách hoạt động](huong-dan-sop0003/img/26-activities-list.png)
*Ảnh 26. Danh sách hoạt động.*

![Sổ cấp mã](huong-dan-sop0003/img/08-number-log.png)
*Ảnh 08. Sổ theo dõi cấp mã đào tạo.*

---

## Bước 6. Danh sách người tham gia (SOP 5.3.4)

- **SOP nói:** lập danh sách theo APD.0117, thông báo trước buổi học, gồm tất cả người thuộc phạm vi đào tạo, kể cả người đang vắng; tự đọc dùng APD.0108.
- **Ai:** đơn vị tổ chức phối hợp đơn vị liên quan.
- **Ở đâu:** mở hoạt động > tab **Người Tham Gia**.
- **Làm thế nào:** hệ thống gợi ý những người mà các ma trận hiệu lực yêu cầu; thêm người khác thì phải ghi lý do (lý do hiện dưới tên, ảnh 22). Khi đủ, bấm **Xác nhận danh sách tham dự** (có ký điện tử). Từ lúc đó chỉ đánh dấu vắng, không xóa người.

![Người tham gia](huong-dan-sop0003/img/22-activity-people.png)
*Ảnh 22. Tab Người Tham Gia.*

---

## Bước 7. Nội dung đào tạo và duyệt nội dung (SOP 5.3.5)

- **SOP nói:** giảng viên chuẩn bị tài liệu và bài kiểm tra theo APD.0009; trưởng đơn vị liên quan và trưởng phòng QA xem xét và phê duyệt.
- **Ai:** giảng viên hoặc người tổ chức chuẩn bị; hai người phê duyệt được chọn.
- **Ở đâu:** mở hoạt động > tab **Tài Liệu Đào Tạo** và **Đánh Giá**.
- **Làm thế nào:** đính kèm tài liệu (tab Tài Liệu Đào Tạo); ở tab Đánh Giá tick **Bắt buộc có bài đánh giá?** và chọn bài kiểm tra đã duyệt trong **Thư viện Bài kiểm tra Đào tạo** (đáp án hiện cùng bài). Khi đủ điều kiện, bấm **Gửi phê duyệt**, **Chọn hai người phê duyệt**; họ ký. Hoạt động chuyển sang **Chờ phê duyệt**, rồi **Đã lên kế hoạch**/**Đã thông báo** sau khi duyệt xong.

![Tab Đánh giá](huong-dan-sop0003/img/24-activity-assessment.png)
*Ảnh 24. Tab Đánh Giá của hoạt động.*

![Thư viện bài kiểm tra](huong-dan-sop0003/img/09-tests-library.png)
*Ảnh 09. Thư viện bài kiểm tra.*

![Màn duyệt](huong-dan-sop0003/img/43-activity-approve.png)
*Ảnh 43. Màn duyệt nội dung đào tạo.*

---

## Bước 8. Thực hiện đào tạo (SOP 5.3.6)

- **SOP nói:** báo HCNS chuẩn bị địa điểm, báo bộ phận chuẩn bị thiết bị, báo học viên và giảng viên; giảng viên chỉ dùng nội dung đã duyệt; sau đào tạo gửi danh sách tham dự cho QA (cùng ngày với tài liệu mới); trễ lịch thì dời sang tháng sau.
- **Ai:** đơn vị tổ chức và giảng viên.
- **Ở đâu:** mở hoạt động; màn **Chuẩn bị đào tạo**, **Thực hiện đào tạo**, **Không gian làm việc của buổi đào tạo**.
- **Làm thế nào:**
  1. **Chuẩn bị** (ảnh 42, 45 bước 1): đánh dấu phòng, thiết bị, tài liệu, thông báo, bài kiểm tra, giấy; có nút **Hoãn** buổi.
  2. **Gửi thông báo cho học viên**: hoạt động sang *Đã thông báo*.
  3. **Bắt đầu đào tạo**: sang *Đang thực hiện*. Bấm **Mở không gian làm việc**: 5 bước **Chuẩn bị, Tham dự, Đào tạo, Đánh giá, Kết quả** (ảnh 45). Điểm danh bằng mã/QR, điểm danh nhanh hoặc từng người; vắng phải ghi lý do.
  4. Khi ghi đủ, giảng viên bấm **Gửi danh sách tham dự cho QA** (ký điện tử).

![Chuẩn bị](huong-dan-sop0003/img/42-activity-prepare.png)
*Ảnh 42. Hoạt động đã lên kế hoạch.*

![Thực hiện](huong-dan-sop0003/img/44-activity-conduct.png)
*Ảnh 44. Hoạt động đang thực hiện (nút Huỷ, Mở không gian làm việc).*

![Không gian làm việc](huong-dan-sop0003/img/45-session-workspace.png)
*Ảnh 45. Không gian làm việc của buổi đào tạo (5 bước).*

---

## Bước 9. Đánh giá, đào tạo lại, người vắng (SOP 5.1.2, 5.3.7)

- **SOP nói:** đánh giá theo hình thức (bài kiểm tra, checklist, tự đọc ký APD.0108); đạt từ 70%, không đạt phải đào tạo lại và tạm ngừng việc; người vắng ghi "Vắng mặt" và học bù với mã gốc thêm hậu tố a, b, c.
- **Ai:** giảng viên ghi kết quả; nhân viên tự đọc xác nhận trong "Đào tạo của tôi".
- **Ở đâu:** Không gian làm việc (bước Đánh giá, Kết quả); **Đào tạo của tôi > Nhiệm vụ của tôi** (nhân viên).
- **Làm thế nào:** giảng viên nhập điểm hoặc kết quả checklist; bài giấy thì in, nhập lại kèm bản scan và có người đối chiếu. Nhân viên tự đọc mở **Nhiệm vụ của tôi** và bấm **Xác nhận tự đọc** (ký). Người không đạt hoặc vắng được mở hoạt động đào tạo lại hoặc học bù (có trong danh sách loại hoạt động).
- **Ghi chú:** "tạm ngừng việc" khi không đạt chỉ gắn cờ và thông báo, không chặn (quyết định D-12 của chủ dự án).

![Nhiệm vụ của tôi](huong-dan-sop0003/img/32-my-training.png)
*Ảnh 32. Màn của nhân viên: Nhiệm vụ của tôi.*

---

## Bước 10. QA xác nhận hoàn thành (SOP 5.3.7, 5.3.10)

- **SOP nói:** đơn vị gửi kết quả cho QA trong 7 ngày làm việc để hoàn thiện hồ sơ và cập nhật hồ sơ cá nhân APD.0014; với tài liệu mới, QA cập nhật ngày hoàn thành đào tạo trên phần mềm.
- **Ai:** người có quyền xác nhận hoàn thành hoạt động đào tạo (người QA hoặc Kiểm soát Tài liệu được cấp quyền này; màn hình ghi "Kiểm soát Tài liệu xác nhận hoàn thành thực tế").
- **Ở đâu:** hoạt động ở trạng thái **Chờ QA xác nhận** > màn **Xác nhận hoàn thành đào tạo**.
- **Làm thế nào:** kiểm tra buổi, người tham dự, kết quả; bấm **Xác nhận hoàn thành** (ký). Hoạt động sang **Hoàn thành**; mỗi người có một dòng trong hồ sơ cá nhân; bản sửa đổi của tài liệu chuyển sang **Sẵn sàng xuất bản** với ngày đó.

![Xác nhận](huong-dan-sop0003/img/46-activity-confirm.png)
*Ảnh 46. Màn QA xác nhận hoàn thành.*

---

## Bước 11. Bản giao việc (SOP 5.3.8)

- **SOP nói:** trưởng đơn vị lập bản giao việc (APD.0024) khi nhân viên học xong **tất cả** nội dung của ma trận cho vị trí; cập nhật khi giao việc mới; hai bên ký.
- **Ai:** trưởng đơn vị (quyền quản lý phân công việc); ngoại lệ (chưa học đủ) cần người QA duyệt.
- **Ở đâu:** Năng lực Nhân sự > **Phân công Công việc**.
- **Làm thế nào:** bấm **Phân công Công việc mới**, chọn nhân viên và vị trí; hệ thống đối chiếu hồ sơ với ma trận hiệu lực (kể cả đã học đúng phiên bản chưa); nếu chưa đủ thì chặn hoặc xin ngoại lệ có lý do. Có hai tab: **Phân Công Công Việc** và **Vị Trí Công Việc Đã Giữ**.

![Phân công công việc](huong-dan-sop0003/img/10-job-assignments.png)
*Ảnh 10. Danh sách phân công công việc.*

![Phân công mới](huong-dan-sop0003/img/31-new-job-assignment-dialog.png)
*Ảnh 31. Tạo phân công công việc mới.*

---

## Bước 12. Chữ ký mẫu (SOP 5.3.9)

- **SOP nói:** đơn vị thu chữ ký mẫu theo FRM.0007 khi có người mới hoặc đổi chữ ký; mỗi người một chữ ký duy nhất; trưởng đơn vị xác nhận.
- **Ai:** đơn vị tải lên; QA xác nhận.
- **Ở đâu:** Năng lực Nhân sự > **Chữ ký mẫu**.
- **Làm thế nào:** tải bản scan chữ ký mẫu của nhân viên; QA xác nhận. Việc ký và xác nhận của trưởng đơn vị làm trên **giấy**; hệ thống giữ bản scan (quyết định D-FRM-2).

![Chữ ký mẫu](huong-dan-sop0003/img/11-specimen-signatures.png)
*Ảnh 11. Màn chữ ký mẫu.*

---

## Bước 13. Hồ sơ đào tạo cá nhân (SOP 5.3.10)

- **SOP nói:** QA quản lý hồ sơ từng người theo APD.0014, cập nhật liên tục và gửi tệp cho đơn vị; in hằng năm hoặc khi có yêu cầu; lưu ít nhất 10 năm sau khi nhân viên nghỉ.
- **Ai:** QA.
- **Ở đâu:** Hồ sơ Đào tạo & Tuân thủ > **Hồ sơ Đào tạo**, **Xuất Hồ sơ Đào tạo**, **Tuân thủ Đào tạo**.
- **Làm thế nào:** **Hồ sơ Đào tạo** liệt kê từng dòng (người, mã đào tạo, chủ đề, tài liệu, ngày hoàn thành). **Xuất Hồ sơ Đào tạo** tạo APD.0014 theo người hoặc bộ phận. Từ 2026-11-30, mỗi ngày hệ thống e-mail hồ sơ đã thay đổi cho trưởng đơn vị kèm tệp, và nhắc QA in theo năm. **Tuân thủ Đào tạo** cho biết ai còn thiếu so với ma trận.

![Hồ sơ đào tạo](huong-dan-sop0003/img/12-records.png)
*Ảnh 12. Hồ sơ đào tạo.*

![Xuất hồ sơ](huong-dan-sop0003/img/13-record-exports.png)
*Ảnh 13. Xuất hồ sơ đào tạo.*

![Tuân thủ](huong-dan-sop0003/img/15-compliance.png)
*Ảnh 15. Tuân thủ đào tạo.*

---

## Bước 14. Người mới, chuyển vị trí (SOP 5.1.1, 5.3.11)

- **SOP nói:** nhân viên mới học đào tạo ban đầu gồm ba phần (HCNS, QA, đơn vị); đào tạo lại khi vắng trên 6 tháng; chuyển bộ phận thì trưởng bộ phận tiếp nhận rà soát hồ sơ và đào tạo bổ sung; chuyển cơ sở thì học như người mới.
- **Ai:** QA và trưởng đơn vị.
- **Ở đâu:** Năng lực Nhân sự > **Rà soát Đào tạo** (tab **Cảnh Báo** và **Rà Soát**).
- **Làm thế nào:** hệ thống quét danh sách người dùng và Nhật ký Kiểm toán, phát hiện người mới, người quay lại sau nghỉ dài, người chuyển bộ phận và tạo **cảnh báo** (ảnh 14, ví dụ "Thiếu ngày vào công ty"). Người có quyền mở **Rà soát mới**, đối chiếu hồ sơ với ma trận mới và mở **Lớp đào tạo ban đầu** (một hoạt động, ba buổi theo đơn vị).
- **Ghi chú:** SOP.0003 5.3.11 nói về chuyển *cơ sở*; theo trao đổi 2026-11-30, "chuyển cơ sở" ở đây là chuyển *bộ phận*, và phần quản lý nhiều cơ sở đã bỏ.

![Rà soát đào tạo](huong-dan-sop0003/img/14-personnel-reviews.png)
*Ảnh 14. Cảnh báo người mới hoặc chuyển vị trí.*

![Rà soát mới](huong-dan-sop0003/img/30-new-review-dialog.png)
*Ảnh 30. Hộp thoại "Rà soát mới".*

---

## Phần SOP có mà phần mềm chưa làm hoặc chỉ làm tay

(Theo `GAP-TR-007` và `GAP-TR-008`, chưa kiểm lại từng dòng hôm nay.)
- CAPA, kiểm soát thay đổi, đánh giá chỉ là nhãn lý do của đào tạo đột xuất, chưa liên kết tới hồ sơ nguồn.
- Sổ cấp mã FRM.0044 và chữ ký mẫu FRM.0007 giữ **trên giấy** theo quyết định của chủ dự án; phần mềm có bản điện tử hỗ trợ.
- Chưa thấy kiểm tra cấp tài liệu (cấp 4) khi thêm SOP vào ma trận.
