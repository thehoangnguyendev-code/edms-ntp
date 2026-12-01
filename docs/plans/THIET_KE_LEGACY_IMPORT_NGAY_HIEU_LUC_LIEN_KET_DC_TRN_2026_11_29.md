# Thiết kế: Legacy Import, ngày hiệu lực và liên kết Document Control – Training Management

**Viết cho:** chủ dự án (người giữ vai QA) để tick chọn. **Lập:** 2026-11-29. **Căn cứ:** SOP.0001 (5.3.1 bước 5, 5.3.2, 5.3.3, 5.3.4, 5.3.6), SOP.0003 (5.1.3, 5.3.x), các điều chỉnh của chủ dự án ngày 2026-11-29, và mã nguồn hiện tại.
**Trạng thái (2026-11-29):** đã làm theo ★ cho mục 1 đến 4, 6 và 7; mục 5 giữ như hiện nay theo chủ dự án. Màn "Kế hoạch rà soát tài liệu" đã bỏ theo chủ dự án (2026-11-29): tìm tài liệu đến hạn bằng cột và bộ lọc "Review Date" ở All Documents. Bằng chứng và phần còn mở: DEC-DOC-2026-11-29-03 trong Decision Log; `eqms-backend/docs/validation/evidence/training_2026_11_28/`. Không phải phê duyệt GMP.

## 0. Nguyên tắc liên kết hai module (áp dụng cho mọi mục dưới)

Một nguồn sự thật duy nhất cho "tài liệu này phân phối và đào tạo cho ai": **Distribution List của revision** (`document_distribution`). Document Control chỉ ghi và đọc danh sách này; Training Management ghi đánh giá của bộ phận, danh sách người cần đào tạo, hoạt động đào tạo và kết quả, và đọc lại để Document Control biết khi nào được phát hành. Hai module nói chuyện với nhau qua một cửa hẹp (`TrainingRevisionHooks`), không đọc bảng của nhau. Hồ sơ giấy cũ, tài liệu mới và tài liệu nâng phiên bản đều đi qua cùng một nguồn, nên màn hình và báo cáo không có "đường riêng".

| Sự kiện | Document Control | Training Management |
|---|---|---|
| Tạo tài liệu, lưu lần 2 | Ghi Distribution List | Báo trưởng từng bộ phận (email) |
| Tạo revision / nâng phiên bản | Chép danh sách từ revision trước | Mỗi bộ phận đánh giá lại |
| Phê duyệt xong | Chặn đến khi mọi bộ phận đã đánh giá và gửi danh sách; sang Pending Training hoặc Ready for Publishing | Mở hoạt động đào tạo, mỗi bộ phận một buổi, người từ danh sách đã gửi |
| Đào tạo xong | Nhận xác nhận của DCO, ghi ngày hoàn thành đào tạo, sang Ready for Publishing | Hoàn tất hoạt động, ghi hồ sơ đào tạo cá nhân (QA giữ) |
| Phát hành | Tính ngày hiệu lực; Controlled copy | Hồ sơ đào tạo gắn với revision Effective |
| Import từ giấy | Tạo revision lịch sử Effective | Ghi hoạt động LEGACY, danh sách bộ phận, hồ sơ cá nhân |

## 1. "Người nêu tên sau khi import" (điểm còn mở thứ nhất)

Ví dụ: tài liệu SOP.0016 revision 1.0.0 import hôm nay khi chưa tìm thấy tờ đào tạo giấy; hệ thống ghi "chỉ có bộ phận của tài liệu, không đào tạo". Tuần sau QA tìm thấy tờ giấy, vào hàng đợi, đính kèm bản scan và nêu tên 8 người của QC và HRA. Hiện hệ thống ghi đủ hồ sơ đào tạo cá nhân cho 8 người, nhưng tab Distribution List của revision vẫn chỉ có bộ phận của tài liệu, ghi "không đào tạo": hai module nói hai điều khác nhau.

**Đề xuất ★:** khi bằng chứng được nộp từ hàng đợi, hệ thống dựng lại Distribution List của revision đó từ bằng chứng (thêm bộ phận QC, HRA; bộ phận của tài liệu chuyển từ "không đào tạo" sang "có đào tạo", ghi thêm một dòng đánh giá mới, không sửa dòng cũ vì đánh giá bất biến). Có ghi Audit Trail. Không cần quyết định thêm.

## 2. Form Legacy Import: bỏ khái niệm Required Training

Vấn đề của form hiện tại: một công tắc "Required Training" cho **cả tài liệu**, cùng lý do và Training Period, áp cho mọi revision. Thực tế revision 2015 có thể không đào tạo, revision 2020 có. Công tắc này là thiết kế cũ, và cũng làm mất người học nếu không chọn được họ.

**Phương án A ★ (khớp SOP.0003 và dữ liệu giấy EU-GMP):** bỏ công tắc, bỏ lý do, bỏ Training Period ở cấp tài liệu. Mỗi revision có **một lựa chọn trong ba**:
1. **Có đào tạo, có hồ sơ giấy:** Training Number giấy, ngày hoàn thành, chủ đề, giảng viên, hình thức, scan APD.0108 hoặc APD.0117, và **bảng người học**: Họ tên, Mã nhân viên, Bộ phận (đúng như tờ giấy).
2. **Có đào tạo nhưng mất hồ sơ giấy:** khai báo kèm lý do bắt buộc (như hiện nay).
3. **Revision này không phải đào tạo:** chỉ cần chọn, không cần lý do (tài liệu không đào tạo là kết quả đánh giá của bộ phận, không phải lý do phải biện minh).

Cờ "yêu cầu đào tạo" của revision được **suy ra** (1 hoặc 2 là có). Distribution List mỗi revision lập từ bảng người học (đã làm). Training Period không còn ý nghĩa với bản lịch sử.

**Người học không còn tài khoản (nghỉ việc):** bảng người học cho nhập dòng **không có tài khoản** (họ tên, mã nhân viên, bộ phận chọn từ danh sách). Dòng đó **được lưu và hiện** trong danh sách đã gửi của revision và trong hoạt động LEGACY, nhưng không tạo hồ sơ đào tạo cá nhân (không có người để gắn). Nhờ vậy không mất ai đã học trên giấy. Cần thêm một bảng (`training_legacy_trainees`: bằng chứng, họ tên, mã nhân viên, bộ phận, tài khoản có hay không).
- ☐ A ★ (ba lựa chọn, dòng người học không có tài khoản)
- ☐ A′ như A nhưng chỉ nhận người còn tài khoản (đơn giản hơn; người nghỉ việc không được ghi)
- ☐ B giữ công tắc cũ (không khuyến nghị)

## 3. Ngày hiệu lực khi không còn "Required Training" lúc tạo

SOP.0001 5.3.3: có đào tạo thì ngày hiệu lực là **ngày hoàn thành đào tạo thực tế** (DCO cập nhật ngay trong ngày nhận danh sách người học); không đào tạo thì là **ngày phê duyệt**. SOP không có độ lệch ngày hay "tính từ sự kiện khác".

Màn Document Properties hiện có hai khối (Required và Non-Required Training, mỗi khối một cơ sở và số ngày), gắn với cờ "Requires Training lúc tạo". Cờ đó nay được **suy ra** từ đánh giá của các bộ phận lúc phê duyệt, nên khối vẫn chạy nhưng lời mô tả sai.

**Đề xuất ★:**
- Đổi tên hai khối thành **"Revision có đào tạo"** và **"Revision không đào tạo"** (có đào tạo = ít nhất một bộ phận cần đào tạo), sửa lời mô tả.
- Mặc định đúng SOP: có đào tạo → *After Training completion*, 0 ngày; không đào tạo → *After Approval*, 0 ngày. Nếu Admin đặt khác thì hiện cảnh báo "khác SOP.0001 5.3.3" (vẫn cho lưu, ghi Audit Trail như hiện nay).
- "After Training completion" = ngày DCO **xác nhận hoàn thành đào tạo thực tế** (mục 4), mặc định là ngày buổi cuối đã diễn ra, DCO sửa được kèm lý do, không sớm hơn ngày phê duyệt và không ở tương lai.
- Đào tạo xong nhưng quá 10 ngày kể từ phê duyệt (SOP.0003 5.1.3): vẫn cho hoàn tất, nhưng ghi cảnh báo trên revision và báo QA.
- ☐ ★ như trên · ☐ chỉ đổi tên và mô tả, giữ nguyên mặc định · ☐ khác: ……

## 4. Gộp bước hoàn tất đào tạo (SOP.0001 5.3.3)

SOP: DCO-QA cập nhật ngày hoàn thành ngay trong ngày thì tài liệu **tự động** sang Ready for publishing. Hiện cần hai bước tay (xác nhận hoàn tất hoạt động, rồi Complete Training trên revision).
**Đề xuất ★:** xác nhận hoàn tất của DCO (một chữ ký) ghi luôn ngày hoàn thành đào tạo của revision và chuyển revision sang Ready for Publishing. Nếu có nhiều tài liệu chung một hoạt động (nhóm nâng phiên bản) thì chuyển tất cả. ☐ ★ · ☐ giữ hai bước

## 5. Controlled copy lấy người nhận từ Distribution List (SOP.0001 5.3.1 bước 5, 5.3.4)

Xác nhận của chủ dự án: hiện **chưa liên kết**; khi yêu cầu Controlled copy thì chọn người nhận riêng. SOP: danh sách gồm cá nhân đại diện từng bộ phận; mỗi lần chỉ chọn một người nhận.
**Đề xuất ★:**
- Mỗi dòng Distribution List có **Người đại diện** (mặc định trưởng bộ phận; DCO sửa được; bộ phận chưa có trưởng thì bắt DCO chọn).
- Form yêu cầu Controlled copy có nút chọn nhanh "Từ Distribution List": liệt kê người đại diện từng bộ phận; vẫn **chọn từng người một** như SOP, và vẫn cho chọn người ngoài danh sách (kèm lý do, đã có ô Comment).
- Tab Distribution List hiện thêm cột **Controlled copy** của mỗi bộ phận (Chưa cấp / Đã cấp ngày … / Đã thu hồi), để DCO thấy bộ phận nào đã nhận bản cứng.
- ☐ ★ · ☐ chỉ chọn nhanh, không thêm cột · ☐ giữ như hiện nay

## 6. Rà soát định kỳ (SOP.0001 5.3.6) khi chưa có module Sai lệch

Chủ dự án: tài liệu quá hạn rà soát thì **chỉ gửi thông báo**.
- Giữ email quá hạn hiện có cho Author và Owner; **thêm DCO-QA** vào người nhận, và nhắc lại mỗi tuần cho đến khi ghi ngày rà soát (hiện chỉ một lần).
- Thêm thao tác DCO **"Ghi nhận rà soát định kỳ"** (có chữ ký, lưu lịch sử): *Không thay đổi* thì ngày hết hạn cập nhật theo chu kỳ; *Cần thay đổi* thì ghi ngày rà soát và mở revision nâng phiên bản. Báo cáo "Kế hoạch rà soát tài liệu" (APD.0001) liệt kê tài liệu đến hạn trong 3 tháng tới.
- ☐ ★ như trên · ☐ chỉ làm phần thông báo

## 7. Hành vi khi tài liệu quá hạn rà soát

Chỉ thông báo (mục 6), không khóa việc sử dụng. SOP.0001 5.3.5 nói chỉ dùng tài liệu chưa quá hạn: hiển thị nhãn "Quá hạn rà soát" trên tài liệu, Knowledge và Controlled copy mới để người dùng thấy, không chặn. ☐ ★ nhãn · ☐ không làm gì

## Thứ tự làm đề xuất

1. Mục 1 và 2 (Legacy Import khớp hai module), 2. mục 4 và 3 (hoàn tất đào tạo và ngày hiệu lực), 3. mục 5 (Controlled copy), 4. mục 6 và 7 (rà soát).

## Chưa kiểm chứng sau khi làm

Ngày hiệu lực đã được ghi vào Audit Trail theo quy tắc nào (đã có), khả năng đổi tay ngày hoàn thành đào tạo; Vietnamese của các màn mới; hành vi nhóm nhiều tài liệu chung một hoạt động.
