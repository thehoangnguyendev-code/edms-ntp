# Giám sát EQMS (Prometheus, Alertmanager, Grafana)

## Bật

Thêm vào `.env` hai giá trị bí mật (mã đọc số liệu dài từ 32 ký tự):

    METRICS_SCRAPE_TOKEN=...
    GRAFANA_ADMIN_PASSWORD=...

Rồi chạy:

    docker compose --profile monitoring up -d backend prometheus alertmanager grafana

| Địa chỉ (chỉ trên máy chủ) | Dùng để |
| --- | --- |
| http://localhost:3001 | Bảng theo dõi (đăng nhập `admin`) |
| http://localhost:9090/alerts | Cảnh báo đang bật |
| http://localhost:9093 | Alertmanager (tạm tắt tiếng một cảnh báo) |

## Cần biết

- Số liệu chỉ đọc được bằng mã `METRICS_SCRAPE_TOKEN`. Không đặt mã thì đường `/api/actuator/prometheus` đóng.
- Số liệu không chứa dữ liệu nghiệp vụ: chỉ đường dẫn mẫu, số đếm và thời gian.
- E-mail cảnh báo trên DEV đi vào Mailhog. Máy chủ SMTP và người nhận thật: sửa `alertmanager.yml`.
- Prometheus giữ 30 ngày số liệu, tối đa 2 GB. Đây không phải hồ sơ GMP và không thay cho Audit Trail.
- Cảnh báo "đĩa gần đầy" đo đĩa mà backend nhìn thấy, không đo NAS (NAS có kiểm tra riêng trong Backup & Restore).

## Cảnh báo đi đâu

- Phần lớn cảnh báo: Alertmanager gọi backend (`/api/monitoring/alerts`, cùng mã `METRICS_SCRAPE_TOKEN`), backend gửi in-app và e-mail theo sự kiện **System Monitoring Alert** trong Notifications Administration.
- `EqmsBackendDown`, `EqmsDatabaseConnectionsExhausted`, `EqmsMeasurementsUnavailable`: Alertmanager tự gửi e-mail (`templates/eqms-email.tmpl`), vì ứng dụng có thể không gửi được. Khi đổi Email Design thì sửa cả mẫu này.
