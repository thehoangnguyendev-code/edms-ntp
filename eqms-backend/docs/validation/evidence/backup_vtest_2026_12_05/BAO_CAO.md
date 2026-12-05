# Báo cáo kiểm thử sao lưu và khôi phục trên môi trường ảo (05/12/2026)

## 1. Kết luận
Sao lưu và khôi phục hoạt động đúng trên môi trường ảo: khôi phục được dữ liệu và tệp sau sự cố, đúng đến thời điểm chọn; bản sao lưu hỏng bị chặn. Kết quả kiểm tra là **PASSED_WITH_EXCEPTIONS** (641 tệp thiếu đã nằm trong danh sách ngoại lệ của DEV), không phải PASSED.
Phát hiện **1 lỗi** cần sửa (mục 4) và 1 thiếu sót trong hướng dẫn cài đặt (đã sửa).

## 2. Môi trường
- Bộ EQMS riêng `eqmsvt` (PostgreSQL 17, MinIO, Redis, backend, frontend; cổng, volume, NAS1/NAS2 riêng), chạy bằng chính `docker-compose.yml` và `scripts/backup/infra/`.
- Dữ liệu: bản chép (chỉ đọc) từ DEV: 10.761 tài liệu, khoảng 105.600 dòng Audit Trail, 762 MB tệp. DEV không bị ghi.
- NAS là thư mục trên ổ đĩa của máy tính này; các job được gọi tay (không qua systemd timer).

## 3. Kết quả
| # | Bước | Kết quả | Thời gian | Ảnh |
|---|---|---|---|---|
| 1 | Cấu hình khoá báo cáo và địa chỉ gửi | Đạt | | 01, 02, 03 |
| 2 | Sao lưu cơ sở dữ liệu (749 MB) | Đạt | 87 giây | L1, 04 |
| 3 | Sao lưu tệp (720 MB) | Cảnh báo: 1/834 tham chiếu không có tệp (tham chiếu rác đã biết) | 84 giây | L1, 04 |
| 4 | Chép sang NAS2 | Đạt, 5.005 tệp | 115 giây | L1 |
| 5 | Sự cố: đổi tên 10.761 tài liệu, xoá bảng Audit Trail, xoá bucket `eqms-gmp-revisions` | Không đăng nhập được | | 05, L2, 06 |
| 6 | Diễn tập khôi phục tới T | Đạt (có ngoại lệ): 1.474 tham chiếu, 0 thiếu, 833 nội dung khớp | 194 giây | L3 |
| 7 | Khôi phục thật vòng 1 (cơ sở dữ liệu + tệp) | Đạt (có ngoại lệ): số dòng bằng trước sự cố, số đối tượng mỗi bucket như cũ | 127 giây | L4 |
| 8 | Khôi phục thật vòng 2 (theo thời điểm, giữ MinIO) | Đạt: dữ liệu trước T2 còn, sau T2 mất, tên tài liệu trùng bản gốc (MD5) | 97 giây | L5, 21 |
| 9 | Bản sao lưu bị làm hỏng | Đạt: dừng ở bước checksum, ứng dụng không bị đụng | | L6 |
| 10 | Bản sao trên NAS2 bị làm hỏng | Đạt: báo FAILED, màn hình đỏ; chép lại tệp thì đạt | | L6, 14 |
| 11 | Ghi hồ sơ khôi phục và QA duyệt bằng chữ ký điện tử | Đạt: RSR-2026-0001 Approved, ESIG-2026-011993 | | 16, 17, 18, 19 |

## 4. Phát hiện
1. **Lỗi (chưa sửa): khôi phục theo thời điểm làm mất báo cáo mà EQMS đã nhận sau thời điểm đó.** Báo cáo diễn tập (17:06) được EQMS nhận, sau đó cơ sở dữ liệu lùi về 17:01 nên báo cáo biến mất khỏi EQMS. Tệp vẫn nằm trong `reports/sent` nên không được gửi lại. Cùng cơ chế này áp dụng cho báo cáo sao lưu hằng đêm. Đã cứu bằng tay (chuyển tệp về `reports/pending`, `7_resend_lost_report.log`). Đề xuất: `restore.sh production` tự đưa các báo cáo gửi sau thời điểm khôi phục về hàng chờ.
2. **Hướng dẫn cài đặt thiếu bước tạo thư mục `wal` trên NAS1**: lưu WAL thất bại 3 lần cho đến khi tạo thư mục. Không mất đoạn WAL nào. Đã bổ sung vào `INSTALL.md`.
3. Màn hình chi tiết hồ sơ khôi phục hiện tên bảng thô (`app_users`, `audit_logs`...) ở mục Rows.
4. Khi khôi phục theo thời điểm, mọi dữ liệu ghi sau T bị mất khỏi hệ thống đang chạy (chỉ còn trong volume `before-restore`). Quy trình vận hành cần quy định cách đối chiếu và nhập lại.

## 5. Sai sót trong lúc thử
Ở vòng 1, lệnh chờ trong kịch bản thử không chờ, nên dòng đánh dấu "trước T" thực tế được ghi sau T 0,5 giây và bị loại khi khôi phục (đúng với T). Vì vậy việc "giữ dữ liệu trước T" được kiểm lại ở vòng 2, tính giờ bằng đồng hồ của cơ sở dữ liệu.

## 6. Chưa kiểm
NAS thật qua mạng, systemd timer, máy chủ Linux thật, dữ liệu cỡ hàng trăm GB (thời gian trên không dùng làm RTO), mất toàn bộ máy chủ (`--time end`, đã thử ở đợt 04/12/2026), khôi phục từ NAS2.

## Ghi chú về ảnh
Ảnh 01–21 chụp màn hình ứng dụng ảo. Ảnh L1–L6 là nội dung tệp log được dựng thành hình, không phải ảnh chụp cửa sổ dòng lệnh. Nhãn "DEV" trên ảnh là nhãn môi trường của bộ ảo.
