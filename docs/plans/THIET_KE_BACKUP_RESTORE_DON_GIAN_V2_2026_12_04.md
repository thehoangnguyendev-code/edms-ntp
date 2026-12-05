# Backup & Restore đơn giản hoá (bản 2): sao lưu do máy chủ làm, EQMS chỉ theo dõi

Ngày: 04/12/2026 · Trạng thái: **kế hoạch, chờ chủ hệ thống duyệt trước khi gỡ mã** · Thay cho hướng "giai đoạn 1" ngày 02/12 (`THIET_KE_BACKUP_RESTORE_THEO_DOI_GIAI_DOAN_1_2026_12_02.md`) ở các điểm ghi dưới đây.

## 1. Quyết định của chủ hệ thống (04/12/2026)

| Mã | Quyết định | Hệ quả |
|---|---|---|
| BR-21 | Sao lưu hằng đêm **và giữ WAL** (nhật ký giao dịch PostgreSQL) | Khôi phục được tới từng phút, không chỉ tới 0h |
| BR-22 | Bản sao lưu **giữ vĩnh viễn**, chỉ xoá khi chủ hệ thống tự xoá | Script không bao giờ tự xoá; EQMS cảnh báo khi NAS gần đầy |
| BR-23 | **Gỡ hẳn** backup-agent, DB điều khiển và các màn hình cũ | Xem mục 6 (danh mục gỡ) và mục 7 (lưu trữ lịch sử trước khi gỡ) |
| BR-24 | Chu kỳ diễn tập khôi phục **do Admin tuỳ chỉnh** | Một thiết lập trong EQMS; quá hạn thì cảnh báo |

Giữ từ bản trước: SAN + HA chỉ chống hỏng phần cứng; bản sao lưu phải nằm ngoài SAN (NAS1, NAS2). Khôi phục do IT chạy script, **không** làm từ giao diện EQMS.

## 2. Ai làm gì

| Việc | Ai/cái gì làm | Khi nào |
|---|---|---|
| Sao lưu DB (bản vật lý, `pg_basebackup`) | Bộ hẹn giờ của hệ điều hành máy chủ | 00:00 hằng đêm |
| Bản xuất DB dạng logic (`pg_dump -Fc`) | Như trên | 00:00, ngay sau bản vật lý |
| WAL | PostgreSQL tự đẩy (`archive_command`) sang NAS1, nén gzip | Liên tục, tối đa 5 phút một tệp (`archive_timeout=300`) |
| Sao lưu tệp MinIO: chép **thư mục dữ liệu** MinIO (rsync, bản chụp hằng đêm, tệp không đổi là hard link tới đêm trước) | Bộ hẹn giờ | 00:30, **sau** DB |
| Chép NAS1 → NAS2 | Bộ hẹn giờ | Mỗi giờ, phút 45 |
| Báo kết quả về EQMS | Cuối mỗi script, gửi 1 báo cáo nhỏ | Sau mỗi lần chạy |
| Khôi phục | IT chạy `restore.sh` | Khi cần, hoặc khi diễn tập |
| Ghi nhận diễn tập, ký xác nhận | QA/Admin trên EQMS | Theo chu kỳ Admin đặt (BR-24) |

Vì sao DB trước, MinIO sau: các bucket GMP có versioning + Object Lock nên tệp chỉ thêm, không mất. Bản MinIO lấy sau luôn chứa mọi tệp mà bản DB nhắc tới. Khi khôi phục, tệp thừa trong MinIO là vô hại.

Vì sao có hai bản DB: bản vật lý + WAL cho phép khôi phục tới một thời điểm, nhưng phải đúng phiên bản PostgreSQL. Bản `pg_dump` khôi phục được trên phiên bản khác, dùng khi nâng cấp hoặc chuyển máy.

## 3. Script (đặt trong `scripts/backup/infra/`)

| Tệp | Việc |
|---|---|
| `backup.env.example` | Đường dẫn NAS1/NAS2, kết nối DB, alias MinIO, địa chỉ + khoá gửi báo cáo |
| `backup-db.sh` | `pg_basebackup` (+ `pg_verifybackup`) + `pg_dump -Fc` vào `NAS1/db/<yyyy-mm-dd_hhmmss>/` (làm trong `.partial`, đổi tên khi xong), tạo `SHA256SUMS`, gửi báo cáo |
| `backup-files.sh` | Chép thư mục dữ liệu MinIO vào `NAS1/files/<yyyy-mm-dd_hhmmss>/` (rsync `--link-dest`); bản chỉ được dùng khi có `.backup-complete` (ghi cuối cùng); kiểm nhẹ: mọi tệp DB nhắc tới có thư mục đối tượng; gửi báo cáo |
| `wal-archive.sh` | Được `archive_command` gọi: nén 1 tệp WAL vào `NAS1/wal/` (kiểm giải nén lại, không ghi đè; tệp trùng y hệt thì chấp nhận) |
| `replicate-nas.sh` | `rsync -aH` NAS1 → NAS2 (không xoá, không ghi đè), kiểm từng bản DB / bản tệp / WAL theo checksum, ghi `NAS2/.verified`, gửi báo cáo |
| `restore.sh` | `rehearsal` (dựng DB + MinIO riêng trên mạng cách ly, NAS chỉ đọc) hoặc `production` (dừng ứng dụng, đẩy WAL cuối lên NAS, giữ DB cũ trong volume before-restore, khôi phục, kiểm, chỉ bật lại ứng dụng khi kiểm đạt). `--time "T"` hoặc `--time end` |
| `verify-restore.sh` | Đối chiếu: mọi tệp DB tham chiếu có trong MinIO **đúng version id**, SHA-256 khớp; số bản ghi chính; danh sách ngoại lệ QA đã chấp nhận (`--accepted-missing`) cho kết quả PASSED_WITH_EXCEPTIONS |
| `references.sql` | Danh sách tệp DB tham chiếu (8 nguồn, kể cả khoá dạng `minio://bucket/key?versionId=`) |
| `systemd/` | `eqms-backup@.service` + 3 timer (00:00 / 00:30 / mỗi giờ :45), khoá `flock` một việc một lúc; `INSTALL.md` |

Trên DEV (Docker Desktop, không có NAS) script chạy với thư mục `./backups/dev/nas1` và `nas2` để thử. Môi trường thật chỉ cần đổi đường dẫn trong `backup.env`.

Không script nào xoá bản sao lưu (BR-22). EQMS hiện dung lượng NAS còn trống, và cảnh báo ở mức 80% / 90%.

## 4. Phần còn lại trong EQMS

### 4.1 Dữ liệu (DB chính, migration mới)
- `backup_report`: mỗi lần script chạy là một dòng: loại (DB, FILES, REPLICATE; WAL không gửi báo cáo, EQMS đọc `pg_stat_archiver`), thời điểm bắt đầu/kết thúc, kết quả, dung lượng, số tệp, checksum tóm tắt, nơi lưu, dung lượng NAS còn trống, máy gửi. Chỉ thêm, không sửa, không xoá.
- `restore_rehearsal`: mỗi lần diễn tập: ngày, bản dùng để khôi phục, thời điểm khôi phục tới, kết quả đối chiếu, thời gian thực hiện, người thực hiện, người xác nhận (chữ ký điện tử), ghi chú, tệp bằng chứng.
- Thiết lập (bảng cấu hình hiện có): chu kỳ diễn tập (BR-24, số tháng), giờ hạn chót của bản đêm, ngưỡng cảnh báo NAS.

### 4.2 API
- `POST /api/integrations/backup-reports`: script gửi báo cáo, xác thực bằng khoá riêng (header) và giới hạn IP máy chủ. Không cần đăng nhập người dùng.
- `GET /api/backup-monitoring/overview | reports | rehearsals`, `POST /api/backup-monitoring/rehearsals` (có e-sign).

### 4.3 Màn hình (thay toàn bộ màn cũ)
- **Backup & Restore → Tổng quan:** bản DB đêm qua, bản tệp đêm qua, WAL gần nhất (bao nhiêu phút trước), NAS2 đã đồng bộ chưa, dung lượng NAS, lần diễn tập gần nhất và hạn lần tới.
- **Backup & Restore → Lịch sử sao lưu:** danh sách báo cáo, lọc/tìm/phân trang phía máy chủ.
- **Backup & Restore → Diễn tập khôi phục:** danh sách + ghi nhận một lần diễn tập + ký xác nhận.
- **Backup & Restore Administration → Thiết lập:** chu kỳ diễn tập, ngưỡng cảnh báo, khoá gửi báo cáo (tạo lại/thu hồi), địa chỉ IP được gửi.

### 4.4 Cảnh báo (qua hệ thống thông báo hiện có)
- Quá giờ hạn mà chưa có bản DB hoặc bản tệp của đêm đó.
- Một script báo lỗi.
- WAL không đến quá 30 phút.
- NAS2 chưa đồng bộ quá 1 ngày.
- NAS vượt 80% / 90%.
- Diễn tập quá hạn theo chu kỳ Admin đặt.

### 4.5 Quyền (thay 17 quyền `backup.*`)
- `backup.module.view`: xem các màn theo dõi.
- `backup.rehearsal.record`: ghi nhận diễn tập.
- `backup.rehearsal.approve`: ký xác nhận diễn tập. Không được là chính người ghi nhận.
- `backup.admin.manage`: thiết lập và khoá gửi báo cáo.

## 5. Khôi phục: quy trình cho IT (`restore.sh`)
1. Chọn: (a) bản đêm ngày X (không `--time`), (b) tới thời điểm T (`--time "yyyy-mm-dd hh:mm:ss"`, UTC+7, phải ở quá khứ): bản vật lý gần nhất trước T + WAL tới T, hoặc (c) mới nhất mà NAS có (`--time end`, dùng khi mất máy chủ).
2. Script kiểm `SHA256SUMS` của bản chọn trước khi ghi bất cứ gì; hỏi xác nhận (gõ `RESTORE`).
3. Dừng ứng dụng. Nếu DB còn chạy: ghi 1 giao dịch rỗng, đổi tệp WAL và **chờ WAL lên NAS** (không lên được trong 2 phút thì dừng, không đổi gì, bật lại ứng dụng).
4. Dừng DB, chép DB hiện tại sang volume `..._before_restore_<thời điểm>` để quay lui; xoá thiết lập khôi phục cũ trong `postgresql.auto.conf`; nạp bản vật lý + WAL.
5. MinIO: mặc định giữ nguyên (`--files keep`), vì MinIO còn nguyên đã có mọi phiên bản. Khi MinIO hỏng: `--files <bản chụp>`, MinIO hiện tại cũng được giữ trong volume before-restore.
6. Chạy `verify-restore.sh`. Chỉ khi đạt mới bật lại ứng dụng; không đạt thì ứng dụng vẫn dừng. Bằng chứng ở `NAS1/restores/<thời điểm>/`.
7. Ghi nhận trong EQMS: diễn tập, hoặc sự cố thật kèm lý do. QA ký.

Lưu ý: khôi phục về thời điểm T làm mất các hoạt động sau T, kể cả Audit Trail. Lần khôi phục thật phải có quyết định của QA và được ghi lại.

## 6. Danh mục gỡ (BR-23)

| Nhóm | Gỡ |
|---|---|
| Docker | dịch vụ `backup-agent`, `backup-control`, mạng `backup-net`, volume `eqms_backup_control_data`, secret GPG; các tệp `docker-compose.backup-*.yml` |
| Mã agent | thư mục `eqms-backup-agent/` (110 tệp Java, 38 migration DB điều khiển) |
| Backend | 9 controller `Backup*Controller`, `BackupAgentClient`, `BackupPolicyService`, `BackupWorkflow`, `BackupRunSummarySyncService`, `BackupAlertDeliveryScheduler`, nguồn xuất Excel, 2 loại báo cáo Backup, thẻ dashboard, sự kiện thông báo backup cũ, mục tìm kiếm toàn cục, menu; biến `APP_BACKUP_AGENT_URL` |
| DB chính | bảng `backup_run_summary`, `backup_run_summary_sync`, `backup_alert_numbers` (sau khi lưu trữ, mục 7); 17 quyền cũ → 4 quyền mới (mục 4.5), chuyển gán quyền cho các hồ sơ truy cập đang có |
| Frontend | `features/backup-restore/` và `features/settings/backup-restore-administration/` (45 tệp), `components/backup-restore/`, `api/backupRestore.ts`, route, menu, breadcrumb, thẻ dashboard, nhãn tìm kiếm |
| Script cũ | `scripts/backup/p1..p3-*`, `provision-*` của agent |

Phần này móc vào khoảng 30 tệp backend và 50 tệp frontend ngoài module, nên gỡ theo thứ tự ở mục 8 và chạy GitNexus `impact` trước mỗi lần sửa.

## 7. Lưu trữ lịch sử trước khi gỡ
DB điều khiển đang giữ lịch sử sao lưu, khôi phục, phê duyệt và sổ cái (ledger). Trên DEV đây chỉ là dữ liệu thử: 12 lần chạy, 1 lần diễn tập, 43 sự kiện sổ cái. Trước khi gỡ:
1. `pg_dump` DB điều khiển và 3 bảng backup của DB chính vào `backups/archive/backup-module-<ngày>/`, kèm `SHA256SUMS`.
2. Xuất CSV đọc được cho người (các lần chạy, diễn tập, sự kiện sổ cái).
3. Ghi vào Decision Log: nơi lưu và lý do gỡ.

Trên môi trường thật chưa có dữ liệu này vì chưa triển khai, nên không cần chuyển.

## 8. Thứ tự làm
1. **A. Script + giả lập NAS trên DEV:** chạy thật một vòng 00:00/00:30/01:30 bằng tay, thử khôi phục cả hai kiểu (bản đêm, tới thời điểm T) trên một DB nháp. *Chỉ thêm, chưa gỡ gì.*
2. **B. EQMS phần mới:** migration, API nhận báo cáo, 3 màn theo dõi + thiết lập, cảnh báo, 4 quyền mới.
3. **C. Lưu trữ lịch sử** (mục 7).
4. **D. Gỡ:** frontend cũ → backend cũ → bảng và quyền cũ (migration) → Docker và thư mục agent. Sau mỗi bước: biên dịch, chạy kiểm thử, `detect_changes`.
5. **E. Bằng chứng:** hồ sơ thay đổi theo mẫu `08_ONE_CHANGE_RECORD_TEMPLATE.md`, cập nhật SDS 23.9 phần việc chưa làm.

## 9. Bằng chứng kiểm thử dự kiến
- Một vòng sao lưu đầy đủ trên DEV: các tệp trên NAS giả lập, `SHA256SUMS` khớp, báo cáo hiện trên EQMS.
- Khôi phục tới bản đêm và tới thời điểm T vào DB nháp; `verify-restore.sh` báo 0 tệp thiếu.
- Âm tính: báo cáo sai khoá / sai IP bị từ chối; script lỗi tạo cảnh báo; thiếu bản đêm tạo cảnh báo; người ghi nhận không tự ký xác nhận được.
- Sau khi gỡ: ứng dụng khởi động không cần agent, không còn route hay quyền chết, các kiểm thử frontend/backend đều qua.

## 10. Chưa xác minh / giới hạn
- Đường mạng tới NAS thật (SMB/NFS), quyền ghi và tốc độ chưa biết; DEV dùng thư mục giả lập.
- Thứ tự "ghi tệp lên MinIO trước, ghi DB sau" của ứng dụng (để bản DB không nhắc tới tệp chưa có) chưa kiểm hết trong mã (`FileStorageService` lấy version id từ kết quả ghi tệp, nghĩa là tệp trước).
- Bucket `eqms-templates` không có Object Lock: bản chụp đêm cũ vẫn giữ tệp đã xoá (không xoá bản chụp), nhưng khôi phục MinIO từ bản chụp sẽ đem nó trở lại.
- Hệ điều hành máy chủ thật (systemd) chưa có để thử unit; đã chạy đúng lệnh `ExecStart` trên DEV.
- Mỗi lần chép MinIO từ bản chụp (`cp -a`/`rsync`) mất vài phút với 763 MB; với dữ liệu thật hàng trăm GB cần đo lại thời gian.
- Giữ vĩnh viễn (BR-22) làm NAS đầy dần; cần theo dõi dung lượng thật sau vài tuần.

## 11. Kết quả bước A trên DEV (05/12/2026)
Bằng chứng: `eqms-backend/docs/validation/evidence/backup_2026_12_04/` (A1–A12).

| Thử | Kết quả |
|---|---|
| WAL: ghi đè bị từ chối, tệp trùng chấp nhận, thiếu đích báo lỗi | Đạt |
| Bản DB đêm (1 phút 44 giây; base 445 MB, dump 365 MB), `pg_verifybackup` | Đạt |
| Bản tệp MinIO 3 lần liên tiếp, lần sau chỉ chép tệp đổi (hard link) | Đạt |
| Chép NAS2, có bản hỏng cố ý → FAILED, sửa xong → đạt | Đạt |
| Diễn tập tới thời điểm T: dòng thử trước T còn, sau T mất; 1.474 tham chiếu, 0 thiếu, 641 ngoại lệ đã chấp nhận, 833 nội dung khớp | Đạt (có ngoại lệ) |
| Diễn tập chỉ từ bản đêm | Đạt (có ngoại lệ) |
| Âm tính restore: bản hỏng, thời điểm trước mọi bản, bản không có, trả lời "no", thời điểm tương lai / sai định dạng | Đều dừng, không đổi gì |
| Production trên stack riêng: tới T sau một lần "xoá nhầm"; lần khôi phục thứ hai (timeline mới, đọc lịch sử từ NAS); `--time end` + thay MinIO | Đạt; ứng dụng bật lại; DB và MinIO cũ giữ trong volume before-restore |
| Production âm tính: MinIO mất 1 bucket, giữ MinIO → 244 tệp thiếu → FAILED, ứng dụng vẫn dừng | Đạt |
| Báo cáo FAILED của `backup-db.sh` (thiếu quyền replication trong `pg_hba`) | Đạt |

Thay đổi thiết kế phát hiện khi thử:
1. MinIO chép **thư mục dữ liệu** chứ không `mc mirror`: DB lưu version id của tệp, chỉ thư mục dữ liệu giữ đúng id, các phiên bản cũ và Object Lock.
2. WAL nén gzip: DEV có 166 GB WAL chưa nén; một tệp 16 MB nén còn 35 KB–12 MB. Không nén thì giữ vĩnh viễn (BR-22) không khả thi.
3. Đánh dấu hoàn tất (`.backup-complete`) thay cho đổi tên thư mục: đổi tên thư mục lớn trên ổ chia sẻ Windows bị lỗi.
4. Khoá tệp dạng `minio://bucket/key?versionId=` (`report_artifacts`, `executed_records`) phải được tách ra; trước đó 174 tệp bị báo thiếu nhầm.
5. DEV có 1 tham chiếu rác `test-bucket/test-object-key` (928 bản sửa đổi thử): ghi vào danh sách ngoại lệ DEV, kết quả là PASSED_WITH_EXCEPTIONS, không bao giờ PASSED.
6. Lỗi thật được sửa: (a) bản sao lưu lấy sau một lần khôi phục mang theo thiết lập khôi phục cũ → PostgreSQL từ chối khởi động ("multiple recovery targets"); nay xoá thiết lập cũ trước khi ghi mới. (b) Khôi phục ngay sau hoạt động cuối thất bại ("recovery ended before configured recovery target was reached") vì tệp WAL cuối chưa lên NAS; nay đẩy WAL lên và chờ trước khi dừng DB. (c) Thiếu cách khôi phục tới mới nhất: thêm `--time end`.
7. `pg_hba.conf` cần dòng replication cho mạng Docker của EQMS (bước cài đặt, `systemd/INSTALL.md`); nên cố định subnet trong compose.
8. Dịch vụ `pg-maintenance` hiện có xoá base backup quá 14 ngày, trái BR-22: gỡ ở bước D.

Chủ hệ thống quyết (05/12/2026): xoá volume WAL cũ `eqms_eqms_pg_archive` (178 GB, chưa nén) và các thư mục thử `backups/dev/nas1-prodtest*`. Đã làm: bỏ mount khỏi `docker-compose.yml`, tạo lại container postgres (WAL vẫn lên NAS1, 0 lỗi), xoá volume và thư mục. Container `eqms-pg-maintenance` đã dừng và xoá vì chỉ chạy với volume này; tệp `docker-compose.pg-maintenance.yml`, `scripts/backup/pg-maintenance.sh`, volume `eqms_eqms_pg_basebackup` (2,65 GB) và `D:\eqms-dev-backups` còn lại, gỡ ở bước D.


## 12. Kết quả bước B trên DEV (05/12/2026)

Đã dựng và triển khai lên DEV: V920 (4 bảng, trigger chỉ-thêm, ràng buộc người quyết ≠ người ghi, 3 quyền mới), API nhận báo cáo `POST /api/integrations/backup-reports` (danh sách IP/dải được phép + khoá báo cáo dạng băm), 4 màn (Tổng quan sao lưu, Lịch sử sao lưu, Hồ sơ khôi phục, Cài đặt giám sát sao lưu), cảnh báo qua hệ thống thông báo (mở/báo một lần/đóng), hồ sơ khôi phục có ký điện tử, tìm kiếm chung, tiếng Việt. `restore.sh` gửi báo cáo RESTORE; `common.sh` đưa báo cáo bị EQMS từ chối vì nội dung (400/409/422) sang `reports/rejected`, còn sai khoá/địa chỉ thì giữ chờ.

Kiểm thử (bản sao DB, không ghi vào DB DEV): 85 mục đạt; 2 mục ghi FAIL do kỳ vọng của bài test sai (đã giải thích); 5 lỗi phát hiện và đã sửa. Bằng chứng và ảnh: `eqms-backend/docs/validation/evidence/backup_2026_12_05/` (README).

Đề xuất của tôi, chờ chủ hệ thống xác nhận:
- Người nhận cảnh báo: kiểm tra sao lưu → người có `backup.admin.manage`; diễn tập quá hạn → `backup.rehearsal.record`; hồ sơ chờ quyết → `backup.rehearsal.approve`.
- Cấp quyền: ghi nhận khôi phục + cài đặt → bộ SYSTEM_ADMINISTRATION và ADMIN_NO_BYPASS_SET; phê duyệt + xem → ROLE_QUALITY (trên DEV hiện chỉ `quality.lead1`).
- QA được phép phê duyệt cả hồ sơ diễn tập FAILED (xác nhận đã ghi nhận đúng), nhưng diễn tập FAILED không bao giờ được tính là lần diễn tập đạt.

Còn mở:
1. DEV chưa có khoá báo cáo và địa chỉ được phép: Admin tạo trong Cài đặt giám sát sao lưu, đặt vào `BACKUP_REPORT_TOKEN` (.env) và `REPORT_TOKEN` (backup.env); 10 báo cáo đang chờ trong NAS1 sẽ tự gửi ở lần chạy sau. Cho đến lúc đó DEV báo 5 cảnh báo HIGH (đúng thiết kế).
2. Nội dung cảnh báo (server) chỉ có tiếng Anh.
3. Màn cũ đã ẩn khỏi menu nhưng route và backend cũ còn đến bước D.
4. `AuditObjectRegistryTest` đang lỗi vì `TRAINING_RECORD` (thay đổi Training chưa commit, không thuộc bước này).

## 13. Kết quả bước C, D, E (05/12/2026)

- **C:** đã lưu trữ vào `backups/archive/backup-module-20261205/` và khôi phục thử control DB, số dòng khớp.
- **D:** đã gỡ agent, control DB, màn hình, controller, quyền, thông báo, báo cáo Backup and Restore Runs, cửa sổ bảo trì (V922). Giữ báo cáo Backup and Restore Activity (khác mục 6, cần QA xác nhận). Maintenance Mode trong Configuration vẫn chạy.
- **E:** hồ sơ `eqms-backend/docs/validation/BACKUP_SIMPLIFY_V2_2026_12_05_CHANGE_RECORD.md` (mục "Not done / open" là danh sách còn lại). Đường dẫn dữ liệu cũ đúng là `C:\eqms-dev-backups` (không phải ổ D), hiện chưa xoá.
