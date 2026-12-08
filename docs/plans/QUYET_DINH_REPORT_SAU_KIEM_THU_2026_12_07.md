# Quyết định cần bạn chọn sau đợt kiểm thử Report (07/12/2026)

Đánh dấu `[x]` vào một lựa chọn cho mỗi mục. Phương án **(đề xuất)** là phương án tôi cho là phù hợp EU-GMP nhất.
Căn cứ trích dẫn là diễn giải của tôi, QA cần xác nhận trước khi dùng làm cơ sở chính thức.

## Q1. Tạo mẫu báo cáo trên DEV cho 22 loại chưa có mẫu

Hiện trạng: DEV không có mẫu nào cho 22 loại này (15 loại mới và 7 loại cũ). Mẫu chỉ được tạo trên bản sao để test. Chưa có mẫu thì người dùng không chạy được báo cáo.
Căn cứ: Annex 11 §14 (chữ ký điện tử gắn với đúng người ký); EU GMP Chapter 4 §4.3 (tài liệu do người có thẩm quyền duyệt).

- [ ] **A (đề xuất):** tôi tạo mẫu và gửi duyệt (Pending Approval); QA tự xem và ký duyệt trên màn hình.
- [x] B: tôi tạo và duyệt luôn bằng tài khoản test, đều đánh dấu "không dùng cho GMP" (chỉ hợp lệ trên DEV).
- [ ] C: chưa tạo; phòng ban tự tạo khi cần.

## Q2. PDF của báo cáo quá 10.000 dòng (Sign-in Sessions, Notification Delivery)

Hiện trạng: PDF bị từ chối; CSV và XLSX vẫn ra. Lọc theo khoảng ngày thì ra được PDF.
Căn cứ: Annex 11 §8.1 (phải lấy được bản in rõ ràng của dữ liệu điện tử).

- [ ] **A (đề xuất):** giữ giới hạn; ghi vào hướng dẫn sử dụng là cần PDF thì lọc theo khoảng ngày.
- [x] B: tự chia thành nhiều PDF, đánh số "Phần 1/n".
- [ ] C: nâng giới hạn dòng cho PDF (tệp rất nặng, chạy lâu).

## Q3. Dấu "QA REVIEW COPY" và hình mờ "FOR REVIEW" trên mọi báo cáo DEV

Hiện trạng: do bản trình bày test "QA Review Report (full)" đang bật. Báo cáo ghi "For GMP decisions" vẫn bị in "FOR REVIEW", hai thông tin mâu thuẫn nhau.
Căn cứ: EU GMP Chapter 4 §4.2 (tài liệu rõ ràng, không mơ hồ).

- [x] **A (đề xuất):** chuyển DEV sang bản trình bày "Standard" (không dấu, không hình mờ).
- [ ] B: giữ trên DEV, không mang sang TEST/PROD.

## Q4. Tra người dùng theo họ tên khi có người trùng tên

Hiện trạng: phát hành Controlled Copy bị lỗi khi hai tài khoản cùng họ tên (đã sửa ở hai hàm phát hành). Cách tra theo tên vẫn còn ở người chứng kiến tiêu hủy bản sao (`ControlledCopyService`), `DocumentService` và `RevisionService`. Hàm trong `ControlledCopyService` có mức tác động CRITICAL nên tôi chưa sửa.
Căn cứ: Annex 11 §12.4 (hệ thống ghi nhận danh tính người thao tác); nguyên tắc ALCOA+ "Attributable".

- [x] **A (đề xuất):** một thay đổi riêng, có hồ sơ riêng: mọi chỗ chọn người dùng mã tài khoản; nếu chỉ có họ tên mà trùng thì từ chối với thông báo rõ, không tự chọn.
- [ ] B: chỉ chặn lỗi (trùng tên thì báo lỗi rõ), chưa đổi cách gửi dữ liệu.
- [ ] C: giữ nguyên.

## Q5. Commit

Hiện trạng: phần Report của tôi không tách ra commit riêng cho đúng được. Loại báo cáo "Online Records" cần bảng của migration V927 và V938/V939 đứng sau V926–V937, tất cả đang là việc chưa commit của phiên làm việc kia.
Căn cứ: Annex 11 §10 (thay đổi có kiểm soát và truy vết được).

- [ ] **A (đề xuất):** đợi phiên kia commit xong, rồi tôi commit phần Report thành commit riêng (có `detect_changes`).
- [ ] B: commit chung toàn bộ cây làm việc ngay, gồm cả việc của phiên kia mà tôi chưa kiểm.
- [x] C: chưa commit.
