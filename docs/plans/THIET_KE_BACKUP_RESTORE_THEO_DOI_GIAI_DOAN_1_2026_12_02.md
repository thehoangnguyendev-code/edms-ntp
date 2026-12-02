# Backup & Restore chuyển sang "theo dõi": thiết kế giai đoạn 1

Ngày: 2026-12-02. Trạng thái: **đề xuất, chờ chủ hệ thống duyệt. Chưa sửa code.**
Nhãn dùng như `BACKUP_RESTORE_DISASTER_RECOVERY_DESIGN.md`: [ĐÃ KIỂM TRA] đã đọc trong mã nguồn, [ĐỀ XUẤT] là đề xuất của tôi, [QUYẾT ĐỊNH] cần chủ hệ thống hoặc QA chốt, [CHƯA KIỂM TRA] chưa xác minh.

## 1. Bối cảnh và mục tiêu

Dự kiến triển khai on-premise: máy chủ, lưu trữ SAN và hai NAS. Hạ tầng này có thể sao lưu định kỳ và liên tục (snapshot SAN, WAL archive, nhân bản MinIO) mà không cần thao tác trên giao diện EQMS.

Phần Backup & Restore hiện nay được dựng để phần mềm tự làm tất cả [ĐÃ KIỂM TRA]: một dịch vụ riêng `eqms-backup-agent` với DB điều khiển riêng, lịch, engine sao lưu DB và object, engine restore production, diễn tập restore, store scrub, sao chép thủ công, kế hoạch DR, cảnh báo.

**Mục tiêu giai đoạn 1:** phần mềm cho thấy tình trạng sao lưu do hạ tầng thực hiện, cảnh báo khi có vấn đề, và giữ hồ sơ thử restore. Không gỡ tính năng cũ ở giai đoạn này.

**Không thuộc giai đoạn 1:** gỡ agent, engine restore, lịch, sao chép thủ công (giai đoạn 2, chỉ sau khi hạ tầng có runbook và đã thử restore thật); tự thực hiện sao lưu hoặc restore cho hạ tầng.

## 2. Ai làm gì

| Việc | Hạ tầng (SAN, NAS, quản trị hệ thống) | Phần mềm EQMS |
|---|---|---|
| Sao lưu DB (base backup + WAL liên tục) | Làm | Chỉ nhận báo cáo và đọc trạng thái WAL |
| Sao lưu file trong MinIO | Làm (snapshot SAN hoặc nhân bản bucket) | Chỉ nhận báo cáo |
| Bản sao ngoài cơ sở, bản bất biến | Làm | Hiển thị đích nào đã có bản sao gần nhất |
| Restore thật | Làm theo runbook | Không thực hiện trong giai đoạn 1 |
| Cảnh báo quá hạn hoặc lỗi | Không | Làm |
| Hồ sơ thử restore (ngày, người, kết quả, bằng chứng) | Cung cấp bằng chứng | Ghi, có chữ ký điện tử |
| Kiểm tra toàn vẹn DB ↔ file sau restore | Không | Làm (store scrub, chỉ đọc) |

## 3. Cách phần mềm biết trạng thái

Có ba nguồn, độc lập nhau để một nguồn hỏng không che nguồn khác.

**3.1 Báo cáo từ hạ tầng (chính) [ĐỀ XUẤT].** Cuối mỗi lần chạy, job sao lưu của hạ tầng gọi một endpoint có xác thực và gửi: mã đích, loại (`DATABASE`, `OBJECT_STORE`, `CONFIG`), thời điểm bắt đầu và kết thúc, kết quả (`SUCCESS`, `FAILED`, `PARTIAL`), dung lượng, mã tham chiếu bên ngoài (tên snapshot hoặc backup set), checksum nếu có, thời điểm dữ liệu nhất quán đến (điểm khôi phục).
- Endpoint do backend nhận, dùng token riêng cho từng đích (lưu dạng hash, thu hồi được), không dùng tài khoản người dùng.
- Mỗi báo cáo ghi một dòng bất biến vào sổ của agent (đã có `LedgerService`, ledger băm dây chuyền) [ĐÃ KIỂM TRA: tồn tại; việc tái sử dụng cho nguồn bên ngoài là CHƯA KIỂM TRA].
- Phần mềm **tin** vào báo cáo này, nên giai đoạn 1 hiển thị rõ "do hạ tầng báo cáo, chưa được phần mềm xác minh".

**3.2 Đọc trực tiếp trạng thái Postgres [ĐỀ XUẤT].** Backend đọc chỉ đọc: `pg_stat_archiver` (WAL cuối đã archive, số lỗi), `pg_stat_replication` (nếu có replica), độ trễ replay. Cho biết WAL có thực sự đang được lưu, không phụ thuộc báo cáo của job. Trên DEV đã đo được archiver đang chạy (783 file, 0 lỗi).

**3.3 Kiểm tra toàn vẹn sau restore [ĐÃ KIỂM TRA: store scrub có sẵn].** Giữ `StoreScrubService` ở dạng chỉ đọc: đối chiếu bản ghi DB với file trong MinIO. DB và MinIO là hai nơi riêng, nên khôi phục lệch thời điểm sẽ làm mất file. Người quản trị chạy kiểm tra này sau mỗi lần restore hoặc diễn tập.

## 4. Dữ liệu mới

Một bảng trong DB điều khiển của agent (migration `db/control/V*.sql`), để tái sử dụng cảnh báo hiện có thay vì dựng thứ hai [ĐỀ XUẤT; phải xác minh cảnh báo mở rộng được, xem mục 8]:

- `external_backup_report`: id, mã đích, loại, bắt đầu, kết thúc, kết quả, dung lượng, tham chiếu ngoài, checksum, điểm khôi phục, thời điểm nhận, token đã dùng, dữ liệu thô JSON.
- `external_backup_target`: mã, tên hiển thị, loại, RPO mục tiêu (phút), vị trí (cùng cơ sở hay ngoài cơ sở), bất biến hay không, hạn kỳ vọng giữa hai báo cáo, đang hoạt động.
- `external_restore_test`: id, đích, ngày thử, môi trường, người thực hiện, kết quả (`PASSED`, `FAILED`), điểm khôi phục đã dùng, thời gian restore thực tế, kết quả store scrub, bằng chứng đính kèm, chữ ký điện tử.

## 5. Giao diện [ĐỀ XUẤT]

Thêm vào menu Backup & Restore hiện có, không thay màn hình cũ ở giai đoạn này. Tên theo tên menu, không dùng mã.

1. **Tình trạng sao lưu** (màn hình chính): mỗi đích một dòng: lần thành công gần nhất, tuổi so với RPO, trạng thái (Đạt, Sắp quá hạn, Quá hạn, Lỗi, Chưa có báo cáo), nơi lưu, có bản ngoài cơ sở hay bất biến không. Phía trên cùng: WAL archive (lần cuối, số lỗi), dung lượng còn trống nếu hạ tầng báo.
2. **Lịch sử báo cáo:** danh sách phân trang, lọc ở máy chủ (đích, kết quả, khoảng ngày), theo chuẩn màn hình danh sách hiện có. Thời gian dạng `dd/MM/yyyy HH:mm:ss` UTC+7. Không hiển thị UUID.
3. **Thử restore:** danh sách và form ghi hồ sơ thử restore có chữ ký điện tử, đính kèm bằng chứng, nút chạy kiểm tra toàn vẹn.
4. **Cài đặt đích theo dõi:** quản lý `external_backup_target` và token cho từng đích (hiện token một lần khi tạo).
5. **Cảnh báo:** dùng lại tab Alerts, Rules và Recipients đã có, thêm quy tắc mới (mục 6).

Tab và nút theo chuẩn UI của dự án (TabNav, dấu chấm vàng cho form chưa lưu, FilterDrawer cho lọc trên mobile).

## 6. Quy tắc cảnh báo mới [ĐỀ XUẤT]

| Mã | Điều kiện | Mức |
|---|---|---|
| `EXT_BACKUP_STALE` | Không có báo cáo `SUCCESS` trong khoảng kỳ vọng của đích | Cao |
| `EXT_BACKUP_FAILED` | Báo cáo `FAILED` hoặc `PARTIAL` | Cao |
| `EXT_RPO_EXCEEDED` | Tuổi điểm khôi phục gần nhất lớn hơn RPO mục tiêu | Cao |
| `EXT_WAL_ARCHIVE_FAILING` | `pg_stat_archiver` có lỗi mới hoặc WAL cuối quá cũ | Cao |
| `EXT_NO_OFFSITE_COPY` | Không đích ngoài cơ sở nào có báo cáo mới | Trung bình |
| `EXT_RESTORE_TEST_OVERDUE` | Quá chu kỳ thử restore đã đặt | Trung bình |

Chỉ báo cho người cần xử lý, một lần cho mỗi sự cố (nguyên tắc "không thông báo tràn lan"). Gửi qua cơ chế giao nhận cảnh báo đã có, kể cả người nhận chỉ có e-mail.

## 7. Bảo mật và tuân thủ

- Token báo cáo chỉ có quyền ghi báo cáo cho đúng một đích, không đọc được dữ liệu khác, gắn giới hạn tốc độ, ghi audit khi tạo hoặc thu hồi.
- Mọi thay đổi cấu hình đích, RPO, hồ sơ thử restore có audit trail và, với hồ sơ thử restore, chữ ký điện tử [ĐỀ XUẤT; QA xác nhận mức ký].
- Một báo cáo giả hoặc bị trì hoãn có thể che một sự cố sao lưu thật. Biện pháp giảm: nguồn 3.2 độc lập, báo cáo quá hạn tự sinh cảnh báo, và diễn tập restore định kỳ là bằng chứng cuối cùng.
- Màn hình này là bằng chứng **giám sát**, không chứng minh bản sao đọc lại được. Chỉ hồ sơ thử restore có kiểm tra toàn vẹn mới chứng minh điều đó (Annex 11 về sao lưu và kiểm tra khôi phục; điều khoản cụ thể do QA xác nhận).
- `docs/system/` ghi hiện trạng, không phải phê duyệt GMP; hồ sơ thay đổi theo mẫu `08_ONE_CHANGE_RECORD_TEMPLATE.md`, kèm kiểm thử âm tính (token sai, token thu hồi, báo cáo trùng, thời gian lệch, đích không tồn tại) và kiểm thử đồng thời (hai báo cáo cùng lúc).

## 8. Việc phải xác minh trước khi làm

1. **Cảnh báo mở rộng được [ĐÃ KIỂM TRA 2026-12-02].** Có tiền lệ `REPORT_COPY_STALE`: quy tắc được thêm bằng một migration `INSERT INTO backup_alert_rule` (V37), backend báo cho agent qua `POST /internal/alerts/external`, agent chỉ nhận mã trong danh sách `EXTERNAL_CODES` và ghi bằng `insertAlertOnce` (một cảnh báo mở cho mỗi cặp mã + `ref`; gọi lại khi chưa xác nhận không sinh thêm). Người nhận, kênh, giao e-mail (kể cả người chỉ có e-mail) dùng lại nguyên. Phải sửa ba chỗ nhỏ, không sửa lõi:
   - `AlertRuleService.ruleOf`: thêm 6 mã mới vào danh sách mã tự là quy tắc của chính nó (nếu không, mã bắt đầu bằng `EXT_` rơi vào `null`, chỉ báo trong ứng dụng, không theo quy tắc).
   - `InternalAlertController.EXTERNAL_CODES`: thêm 6 mã.
   - `ExternalAlertRequest` hiện không có `ref` (luôn truyền `null`): phải thêm `ref` = mã đích, nếu không NAS 1 quá hạn sẽ che NAS 2 quá hạn (chung một cảnh báo mở).
   - Ngưỡng (RPO, hạn kỳ vọng) dùng được cột `threshold_value/threshold_unit` của quy tắc, nhưng đó là ngưỡng chung cho mọi đích; RPO riêng từng đích vẫn nằm ở `external_backup_target`.
   - Ai đánh giá điều kiện: backend (giống `BackupRunSummarySyncService`) hoặc một job trong agent; đề xuất agent, vì bảng báo cáo nằm ở DB điều khiển.
2. **Đường nhận báo cáo [ĐÃ KIỂM TRA 2026-12-02].**
   - Agent không mở cổng ra ngoài (compose: chỉ mạng `default` và `backup-net`, không có `ports`); backend gọi `http://backup-agent:5600` với một token dùng chung `X-Agent-Token`. Job của hạ tầng **không** gọi thẳng agent được, và không nên mở cổng cho nó.
   - Vì vậy báo cáo đi vào backend: `nginx/nginx.conf` đã chuyển `/api/` tới backend (context path `/api`) và đã giới hạn 50 yêu cầu/giây mỗi IP. Endpoint mới, ví dụ `POST /api/integrations/backup-reports`, phải được thêm vào danh sách `permitAll` của `SecurityConfig` và tự xác thực bằng token của đích trong controller, theo cùng kiểu đã có với `/onlyoffice/**` và `/system/maintenance/**`.
   - Backend chuyển tiếp sang agent bằng `BackupAgentClient.exchange(POST, "/internal/external-reports", body)`; hàm `exchange` chung đã có, **không phải sửa client**. Agent cần một controller nội bộ mới.
   - Đề xuất thêm một `location` riêng trong nginx cho đường này, chỉ `allow` dải IP của máy sao lưu/NAS và `deny all` còn lại, để endpoint không xác thực bằng phiên không mở cho cả mạng người dùng [QUYẾT ĐỊNH: dải IP do hạ tầng cung cấp].
   - Kiểm tra token đặt ở đâu: đề xuất agent giữ hash token cùng bảng đích và tự kiểm; backend chỉ kiểm định dạng, giới hạn kích thước thân, rồi chuyển tiếp nguyên header. Như vậy chỉ một nơi biết token hợp lệ.
3. **Quyền [ĐÃ KIỂM TRA 2026-12-02].** Danh mục có 17 quyền `backup.*`. Phủ được một phần:
   - Tình trạng sao lưu, Lịch sử báo cáo: `backup.module.view`. Đủ.
   - Cảnh báo: `backup.admin.alerts.view` / `backup.admin.alerts.manage`. Đủ.
   - Cài đặt đích theo dõi và cấp token: **thiếu**. Chỉ có `backup.admin.storage.view` và `backup.admin.storage.test`, không có quyền sửa đích. Cấp token là thao tác nhạy cảm, cần quyền mới, ví dụ `backup.admin.monitoring.manage`.
   - Hồ sơ thử restore: `backup.restore.test` hiện nghĩa là "chạy diễn tập trong phần mềm" (`BackupRehearsalController`). Dùng lại sẽ đổi nghĩa của một quyền đang cấp cho người khác; đề xuất quyền mới `backup.restore_test.record` và, nếu BR-14 chọn hai người, `backup.restore_test.approve`.
   - Quyền mới thêm bằng migration như V756, và phải thêm vào `eqms/src/features/settings/permissionCatalog.ts`. Bảng `permissions` có trigger `emergency_guard_*` [ĐÃ KIỂM TRA 2026-12-02]: `lock_emergency_access_guard` chỉ khoá advisory trong giao dịch; `validate_emergency_access_guard` chỉ báo lỗi khi chính sách mạng quản trị đang bật mà tài khoản khẩn cấp mất quyền `settings.config_security.manage`. Thêm quyền mới không làm mất quyền đó, nên trigger không chặn (V756 đã thêm quyền `backup.*` qua cùng trigger).
4. Chạy GitNexus `impact` trên mọi symbol sẽ sửa, và `detect_changes` trước khi commit (CLAUDE.md).
5. Môi trường thử có Postgres thật để kiểm `pg_stat_archiver` trong test.

## 9. Quyết định cần chốt

| ID | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| BR-10 | Hạ tầng gọi endpoint (đẩy) hay phần mềm đọc file trạng thái trên NAS (kéo)? | Đẩy, vì không cần cấp cho phần mềm quyền vào NAS |
| BR-11 | RPO mục tiêu cho DB và cho MinIO | DB ≤ 15 phút nếu có WAL liên tục; MinIO ≤ 24 giờ; QA xác nhận theo rủi ro |
| BR-12 | Danh sách đích theo dõi ban đầu | SAN (DB), SAN (MinIO), NAS 1, NAS 2; đánh dấu NAS nào ngoài cơ sở |
| BR-13 | Chu kỳ thử restore bắt buộc | Mỗi quý; QA xác nhận |
| BR-14 | Hồ sơ thử restore ký bởi ai (một hay hai người) | Người thực hiện ký, người QA duyệt |
| BR-15 | Bản ghi sao lưu do agent tạo trước đây giữ hay lưu trữ khi sang giai đoạn 2 | Quyết định ở giai đoạn 2, nhưng ghi nhận từ bây giờ |
| BR-16 | Màn hình mới đặt cùng menu Backup & Restore hay màn hình riêng | Cùng menu, tab riêng |

## 10. Bằng chứng kiểm thử dự kiến

- Backend: nhận báo cáo hợp lệ, token sai hoặc đã thu hồi, báo cáo trùng (idempotent theo tham chiếu ngoài), thời gian ngoài khoảng cho phép, đích không hoạt động; tính tuổi và trạng thái theo RPO; sinh đúng một cảnh báo cho một sự cố; đọc `pg_stat_archiver` khi archive lỗi.
- Frontend: màn hình trạng thái ở các trạng thái Đạt, Quá hạn, Lỗi, Chưa có báo cáo; chuyển ngôn ngữ giữ nguyên trạng thái; lọc ở máy chủ.
- Chạy thật trên môi trường kiểm thử: một script mô phỏng job của hạ tầng gọi endpoint, cắt báo cáo để thấy cảnh báo quá hạn.
- Không có gì trong tài liệu này đã được thực thi; tất cả trên đây là kế hoạch.

## 11. Chưa kiểm tra / giới hạn

- Chưa biết phần mềm sao lưu cụ thể của hạ tầng (pgBackRest, Veeam, snapshot SAN...) và liệu nó gọi được HTTP hay chỉ ghi file; BR-10 phụ thuộc điều này.
- Chưa kiểm tra mức tải và độ trễ khi nhiều đích báo cùng lúc.
- Chưa có kế hoạch di chuyển cho các màn hình cũ; thuộc giai đoạn 2.
- Tài liệu này không thay thế hồ sơ validation của quy trình sao lưu và restore ở hạ tầng.
