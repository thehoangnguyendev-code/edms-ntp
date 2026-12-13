# Valid Until, Review Date và đào tạo định kỳ SOP: phương án điều chỉnh

Ngày 14/12/2026. Trạng thái: **đề xuất, chưa sửa code**.

Căn cứ: SOP.0001 (mục 5.3.3 và 5.3.6), SOP.0003 (mục 5.3.2), thông tin trích QF-DMS-SDS-V01 do chủ hệ thống cung cấp (chưa đọc bản gốc), đọc code và đọc dữ liệu DEV. Các lỗi nêu dưới đây thấy qua code, **chưa tái hiện trên phần mềm**.

## 1. Hai trường và cách chúng liên hệ

| Trường | Ý nghĩa | Ai đặt | Dùng để |
|---|---|---|---|
| Effective Date | Ngày bắt đầu hiệu lực | Hệ thống (ngày hoàn thành đào tạo, hoặc ngày phê duyệt) | Mốc tính |
| Periodic Review Cycle (Months) | Chu kỳ rà soát | Mặc định theo Document Type, DCO sửa | Mốc tính |
| **Valid Until** | Ngày hết hiệu lực | Hệ thống, khóa: Effective Date + chu kỳ | Hết hiệu lực, hạn của bản sao |
| **Review Date** | Hạn phải rà soát | Hệ thống điền bằng Valid Until; DCO được kéo sớm hơn | Nhắc rà soát, kế hoạch rà soát |

Quy tắc bắt buộc: `Review Date <= Valid Until`.

```
Tài liệu hiệu lực (ban hành, hoặc hoàn thành đào tạo)
      Valid Until = Effective Date + chu kỳ
      Review Date = Valid Until
            |
            |  nhắc trước 3 tháng, 7 ngày, 1 ngày theo Review Date
            v
DCO ghi nhận rà soát (chữ ký điện tử)
      |                                   |
      | Không thay đổi                    | Cần thay đổi
      v                                   v
  Valid Until = ngày rà soát + chu kỳ     Phiên bản mới, đào tạo phiên bản mới
  Review Date = Valid Until               (khi hiệu lực: tính lại từ đầu)
      |
      |  tài liệu có yêu cầu đào tạo
      v
QA lập "Đào tạo định kỳ SOP" (hạn: ngày cuối tháng rà soát)
      |
      v
Duyệt -> mở lớp -> đào tạo -> QA ký dòng
```

Đào tạo định kỳ được kích hoạt bởi **lần rà soát đã ghi nhận**, không phải bởi ngày Valid Until.

## 2. Hiện trạng và lỗi

| # | Vấn đề | Hậu quả | Mức |
|---|---|---|---|
| L1 | Ban hành không điền Review Date; nhắc rà soát lại dựa vào Review Date | Tài liệu hết hạn, bản sao bị hủy mà không ai được nhắc. DEV: 95/103 tài liệu có Valid Until đang trống Review Date | Nghiêm trọng |
| L2 | Ghi nhận rà soát "không thay đổi" chỉ gia hạn Document và Revision, không gia hạn Controlled Copy | Bản sao vẫn hết hạn theo ngày cũ, trái SOP.0001 5.3.6 (tiếp tục sử dụng) | Nghiêm trọng |
| L3 | Mỗi tài liệu chỉ được xử lý hết hạn một lần trong đời | Sau gia hạn hoặc nâng phiên bản, lần hết hạn sau không hủy bản sao, không thông báo | Nghiêm trọng |
| L4 | Nâng phiên bản giữ Review Date cũ | Báo quá hạn sai ngay sau khi ban hành | Cao |
| L5 | Bản PDF ban hành lấy Review Date cũ hoặc trống cho `{{reviewDate}}` | Giá trị in trên tài liệu sai | Cao (nếu mẫu in có dùng) |
| L6 | Nhắc gửi Author và Owner, trong khi quy trình không có Owner | Sai người nhận | Cao |
| L7 | Add SOP trong yêu cầu đào tạo nhận mọi tài liệu, kể cả đã Obsolete hoặc chưa hiệu lực | Lập đào tạo cho tài liệu không còn dùng | Cao |
| L8 | Yêu cầu định kỳ không liên kết với lần rà soát; ngày rà soát gõ tay | Không truy vết được, dễ sót SOP | Cao |

## 3. Phương án điều chỉnh

### Giai đoạn 1: dữ liệu ngày đúng
1. Khi tài liệu hiệu lực (ban hành, hoàn thành đào tạo, nhập tài liệu cũ) và khi ghi nhận rà soát: đặt Review Date = Valid Until.
2. Tính Review Date trước khi tạo PDF ban hành (L5).
3. Khi gia hạn: cập nhật ngày hạn của Controlled Copy đang cấp phát và của đợt cấp phát, **chỉ với bản đang theo hạn của tài liệu**. Bản được đặt hạn ngắn hơn thì giữ nguyên. Đặt lại cờ đã nhắc hết hạn.
4. Cho phép xử lý hết hạn theo từng lần: khóa theo (tài liệu, ngày Valid Until) thay vì chỉ tài liệu.
5. Migration điền bù Review Date = Valid Until cho tài liệu Active đang trống. Giá trị đã có (DEV: 4 tài liệu sớm hơn Valid Until) giữ nguyên.

### Giai đoạn 2: nhắc và chỉnh Review Date
1. Nhắc rà soát theo Review Date: 3 tháng, 7 ngày, 1 ngày, số ngày riêng của tài liệu; quá hạn thì hàng tuần.
2. Người nhận: DCO, Author, Co-Author, Trưởng bộ phận. Bỏ Owner. Cập nhật danh mục thông báo và bản tiếng Việt.
3. Thêm thao tác **Đổi Review Date** riêng trên tài liệu Active: chỉ DCO, chỉ kéo sớm hơn hoặc trả về bằng Valid Until, bắt buộc lý do, chữ ký điện tử, ghi Audit Trail giá trị cũ và mới.
4. Bỏ việc bắt nhập Review Date khi chuẩn bị nâng phiên bản.

Không dùng đường "cấu hình phiên bản kế tiếp" để sửa Review Date: đường đó mở cho Author tải phiên bản mới và gửi thông báo cho Author.

### Giai đoạn 3: yêu cầu đào tạo định kỳ
1. Modal: chọn **tháng rà soát** (chỉ tháng có dữ liệu, kèm số tài liệu chờ) thay cho ô gõ ngày. Hạn duyệt = ngày cuối tháng.
2. Danh sách để tick: tài liệu rà soát "không thay đổi" trong tháng, đang Active, phiên bản hiệu lực có yêu cầu đào tạo, chưa nằm trong yêu cầu định kỳ nào. Cột: mã, tên, phiên bản, ngày rà soát, Valid Until mới.
3. Mỗi dòng lưu liên kết tới lần rà soát (cột mới, được để trống cho dòng thêm tay).
4. Add SOP thêm tay vẫn giữ, nhưng máy chủ chỉ nhận tài liệu đang Active và có phiên bản hiệu lực.
5. Khi gửi duyệt mà còn tài liệu của tháng chưa đưa vào: **cảnh báo, không chặn**, vì SOP cho QA quyết định theo nội dung.
6. Yêu cầu định kỳ hàng năm không đổi.

## 4. Ảnh hưởng tới các phần khác

| Phần | Ảnh hưởng | Việc cần làm |
|---|---|---|
| Báo cáo Document Register: Next Periodic Review, Days To Review, Review Status, lọc theo hạn | Cấu trúc không đổi; số liệu bắt đầu có và đúng | Kiểm thử lại; không phải sửa mẫu báo cáo |
| Báo cáo Periodic Review | Lấy từ lịch sử rà soát | Không đổi |
| Báo cáo Revision, Controlled Copy, Uncontrolled Copy: Valid Until | Controlled Copy hiện ngày mới sau gia hạn | Kiểm thử lại |
| Dashboard "đến hạn rà soát trong 90 ngày" | Số tăng vì dữ liệu được điền | Kiểm thử lại |
| Thư kế hoạch rà soát cho DCO (APD.0001) | Danh sách dài hơn, có tài liệu quá hạn | Báo DCO trước khi cập nhật |
| Cảnh báo quá hạn khi mở tài liệu | Xuất hiện ở nhiều tài liệu hơn | Như trên |
| Mẫu e-mail và biến mẫu in | Giá trị Review Date hết trống | Kiểm thử bản PDF |
| Controlled Copy: xin cấp, hạn tối đa | Theo Valid Until | Không đổi quy tắc |
| Uncontrolled Copy | Hạn chốt lúc cấp | Đề xuất **không** kéo dài bản đã cấp |
| Knowledge Portal, trợ lý, xuất Excel | Chỉ hiển thị | Không đổi |
| Module Training khác (matrix, đào tạo hàng năm, hồ sơ) | Không dùng hai trường này | Không đổi |
| Nhà cung cấp đào tạo (Valid Until) | Trường trùng tên, dữ liệu khác | Không liên quan |

Bản PDF đã ban hành **không đổi** sau khi gia hạn, nên ngày in trên đó là ngày cũ. QA cần quyết định có ghi điều này vào SOP hay không.

## 5. Phân quyền

| Thao tác | Quyền | Thay đổi |
|---|---|---|
| Ghi nhận rà soát | `documents.workspace.operate` (DCO) | Không |
| Đổi Review Date | `documents.workspace.operate`, lý do, chữ ký | Thao tác mới, không thêm quyền mới |
| Lập yêu cầu đào tạo định kỳ | `training.requirement.prepare` (QA) | Không |
| Xem danh sách tài liệu đã rà soát khi lập yêu cầu | `training.requirement.prepare` | Mới: hiện mã, tên, phiên bản của tài liệu, **kể cả tài liệu người lập không mở được** trong Document Control |
| Báo cáo | Quyền báo cáo hiện có | Không |

## 6. Rủi ro

- GitNexus xếp **CRITICAL** cho hàm tính Valid Until (2 nơi gọi trực tiếp, 32 luồng) và cho hàm cấu hình tài liệu Active (54 luồng). Đây là đường ban hành, nên phải kiểm thử ban hành, hoàn thành đào tạo, nhập tài liệu cũ và nâng phiên bản.
- Sau điền bù, tài liệu đã quá Valid Until sẽ bị nhắc hàng tuần. DEV có 89 tài liệu như vậy. Cần thống kê trên dữ liệu thật trước khi cập nhật.
- Tài liệu đã bị hủy bản sao do hết hạn thì gia hạn không tự khôi phục; phải cấp lại.
- DEV: 364 tài liệu Active chưa có chu kỳ rà soát, nên không có Valid Until và không được nhắc. DCO hoặc QA phải bổ sung; phương án này không tự đoán chu kỳ.
- Cần kiểm thử thêm: tài liệu bị Obsolete hoặc nâng phiên bản giữa lúc yêu cầu đã duyệt và lúc mở lớp.

## 7. Cần QA hoặc chủ hệ thống quyết định

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Người nhận nhắc rà soát (SOP.0001 ghi "người soạn thảo") | DCO, Author, Co-Author, Trưởng bộ phận; sửa SOP cho khớp |
| Q2 | Đổi Review Date có cần chữ ký điện tử | Có |
| Q3 | QA thấy mã và tên tài liệu đã rà soát dù không có quyền mở | Cho thấy (thông báo hiện nay đã nêu mã tài liệu) |
| Q4 | Uncontrolled Copy đã cấp có được kéo dài khi gia hạn | Không |

Sau khi chốt, mỗi giai đoạn có Decision Log, change record và kiểm thử riêng. DEV chỉ thay đổi khi chủ hệ thống cập nhật bản mới.
