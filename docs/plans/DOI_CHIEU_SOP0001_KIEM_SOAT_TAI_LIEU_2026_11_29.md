# Đối chiếu SOP.0001 (Kiểm soát tài liệu) với EQMS, và đề xuất

**Viết cho:** chủ dự án (người giữ vai QA). **Lập:** 2026-11-29. **Căn cứ:** `docs/document_docs/SOP.0001.md` (mục 5.1 đến 5.3.6, bảng 5.3.1 đến 5.3.4, lịch sử sửa đổi) và `APD.0002`, so với mã nguồn hiện tại. Đây không phải phê duyệt GMP; các chỗ cần quyết định của chủ quy trình ghi ở cột cuối.

Ký hiệu: ✔ đúng SOP (đã đọc code) · ✘ lệch hoặc chưa có (đã tìm trong code) · ? chưa kiểm chứng.

| # | SOP.0001 nói | Hệ thống | | Đề xuất |
|---|---|---|---|---|
| 1 | 5.3.1 bước 4: Business Unit Quality hoặc Production; Document type theo APD.0002 | 2 Business Unit, 20 Document Type, 24 Sub Type đúng APD.0002 (DEV, 2026-11-29) | ✔ | — |
| 2 | 5.3.1 bước 4: Periodic review cycle theo 5.3.6 | Chu kỳ theo loại tài liệu, tự điền khi tạo, sửa được | ✔ | — |
| 3 | 5.3.1 bước 5: DCO chọn **Distribution list** (cá nhân đại diện từng bộ phận) **và Training Period days** khi tạo tài liệu | Distribution List theo **bộ phận** (trưởng bộ phận đánh giá, gửi danh sách); Training Period lấy mặc định cấu hình (10 ngày), không nhập khi tạo | ✘ | Giữ danh sách theo bộ phận (theo quy trình mới của chủ dự án), thêm **người đại diện** cho mỗi dòng (mặc định trưởng bộ phận, sửa được) để dùng làm người nhận Controlled copy; thêm ô **Training Period (Days)** tùy chọn trên tab Distribution List (mặc định 10). Cần sửa câu chữ SOP.0001 mục 5.3.1 bước 5 cho khớp |
| 4 | 5.3.4: cấp phát Controlled copy theo Distribution list, mỗi lần một người nhận | Controlled copy có chọn người nhận riêng, **chưa lấy từ Distribution List của tài liệu** | ? | Gợi ý người nhận từ danh sách đại diện của dòng 3 |
| 5 | 5.3.2: bản đào tạo xuất từ EDMS ở trạng thái Pending training, **watermark "For only information"**; DCO in, ghi ngày đào tạo dự kiến, phân phối cho bộ phận | Không có bản xuất riêng cho Pending training, không có watermark này | ✘ | Thêm thao tác "Xuất bản đào tạo" ở Pending training: PDF có watermark "For only information", kèm ngày đào tạo dự kiến lấy từ các buổi |
| 6 | 5.3.3: DCO cập nhật **ngày hoàn thành đào tạo thực tế ngay trong ngày** khi nhận danh sách; tài liệu **tự động** sang Ready for publishing | Hai bước tay: DCO xác nhận hoàn tất hoạt động đào tạo, rồi bấm Complete Training trên revision (đã chạy thử) | ✘ | Gộp: xác nhận hoàn tất của DCO ghi luôn ngày hoàn thành đào tạo và chuyển revision sang Ready for publishing, một chữ ký |
| 7 | 5.3.3: ngày hiệu lực = ngày hoàn thành đào tạo (có đào tạo) hoặc ngày phê duyệt (không đào tạo) | Có cấu hình cơ sở tính ngày hiệu lực (After Approval / After Training / After Publish) | ? | Đặt mặc định đúng SOP và chặn cấu hình lệch; kiểm tra bằng một tài liệu thật |
| 8 | 4.1: số phiên bản 1.0.0, 2.0.0, …; phiên bản phụ tạm khi mở sửa tài liệu hiện hành | Bản nháp từ bản Effective tăng số cuối (1.0.1), khi phát hành nâng số chính | ✔ | — |
| 9 | 5.3.4: bản Controlled copy cũ tự chuyển Obsoleted khi phiên bản mới có hiệu lực | Có (Controlled copy tự Obsoleted khi revision mới được phát hành) | ✔ | — |
| 10 | 5.3.1 bước 19–20: đổi tác giả/người kiểm tra/phê duyệt thì DCO cập nhật trước khi upload bản sửa | "Edit Revision for Upgrade" bắt buộc DCO cấu hình trước khi upload (`UPGRADE_NOT_CONFIGURED`) | ✔ | — |
| 11 | 5.3.1: tài liệu REC bỏ qua bước kiểm tra và phê duyệt | Không tìm thấy xử lý riêng cho REC | ✘ | Quyết định: REC đi thẳng Ready for publishing; cần chủ quy trình xác nhận |
| 12 | 5.3.6: email cho người soạn thảo ở mốc 3 tháng, 7 ngày, 1 ngày; Admin chỉnh được | Đã làm (Document Properties > Document Review; chỉ chạy bằng unit test, chưa chạy thật) | ✔ | Chạy thật trên DEV |
| 13 | 5.3.6: **DCO ghi ngày rà soát** lên phần mềm; không thay đổi thì hệ thống tự cập nhật ngày hết hạn; cần thay đổi thì ghi ngày rà soát **và** tạo bản sửa đổi | Không có thao tác ghi ngày rà soát | ✘ | Thêm thao tác "Ghi nhận rà soát định kỳ" trên Document Master (có chữ ký, lưu lịch sử): "Không thay đổi" gia hạn theo chu kỳ; "Cần thay đổi" ghi ngày và mở revision nâng phiên bản |
| 14 | 5.3.6: quá hạn rà soát mà chưa rà soát thì **lập phiếu sai lệch** | Chỉ có email "quá hạn" một lần | ✘ | Tạo việc cần làm cho DCO/QA khi quá hạn, gắn liên kết sang sai lệch (nếu có module) |
| 15 | 5.3.6: mỗi 3 tháng DCO lập danh sách tài liệu đến hạn theo APD.0001 | Không có danh sách/báo cáo này | ✘ | Báo cáo "Kế hoạch rà soát tài liệu" lọc tài liệu đến hạn trong 3 tháng, xuất theo mẫu APD.0001 |
| 16 | 5.3.5: chỉ dùng tài liệu chưa quá hạn rà soát | ? | ? | Kiểm tra hành vi khi tài liệu quá hạn (Knowledge, Controlled copy) |
| 17 | 5.3.1: tài liệu thay thế bản cứng ghi mô tả "Tài liệu này thay thế cho tài liệu bản cứng mã ..." và đi quy trình thường (phiên bản 1.0.0) | Có Legacy Import là đường khác (nhập tài liệu đã hiệu lực kèm hồ sơ đào tạo giấy); SOP.0001 không nhắc | ? | Giữ Legacy Import cho hồ sơ lịch sử; tài liệu ban hành lại trên EDMS đi quy trình thường với mô tả mẫu. Ghi rõ trong SOP |

## Legacy Import (đã làm 2026-11-29)

Hồ sơ đào tạo giấy ghi tên người, mã nhân viên và bộ phận (chủ dự án xác nhận). Vì vậy: mỗi bộ phận có người ghi trên giấy được đưa vào Distribution List của revision lịch sử, được ghi nhận "đã đánh giá, có đào tạo" kèm danh sách những người đó như danh sách đã gửi; bộ phận của tài liệu luôn có trong danh sách; tài liệu không có hồ sơ đào tạo thì chỉ có bộ phận của tài liệu, ghi "không đào tạo". Màn Document Impact Assessment và tab Distribution List đọc cùng nguồn. Lần nâng phiên bản đầu tiên chép danh sách bộ phận từ revision lịch sử và mỗi bộ phận đánh giá lại. Kiểm chứng: `training_2026_11_28/e2e_legacy_distribution.py` 14/14.

Còn mở: người được nêu tên **sau** khi import (bổ sung bằng chứng từ hàng đợi) chưa tự cập nhật danh sách bộ phận; ô Required Training và lý do trên form Legacy Import vẫn còn (khai báo lịch sử của từng revision).

## Thứ tự làm đề xuất

1. Dòng 13 đến 15 (rà soát định kỳ): SOP.0001 5.3.6 mô tả cả quy trình, hệ thống mới có phần email.
2. Dòng 6 (một bước hoàn tất đào tạo) và dòng 3 (đại diện, Training Period).
3. Dòng 5 (bản đào tạo For only information), dòng 4 (Controlled copy theo danh sách), dòng 11 (REC).
