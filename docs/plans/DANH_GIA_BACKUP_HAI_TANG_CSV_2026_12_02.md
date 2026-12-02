# Backup & Restore hai tầng: đánh giá CSV và thiết kế kỹ thuật khớp codebase

Ngày: 2026-12-02. Trạng thái: **đề xuất, chưa sửa code, chưa chạy cấu hình nào trong tài liệu.**
Nhãn: [ĐÃ KIỂM TRA] đã đọc trong mã nguồn hoặc DB DEV ngày 2026-12-02; [ĐỀ XUẤT]; [QUYẾT ĐỊNH] cần chủ hệ thống/QA chốt; [CHƯA KIỂM TRA].
Liên quan: `THIET_KE_BACKUP_RESTORE_THEO_DOI_GIAI_DOAN_1_2026_12_02.md` (giai đoạn 1 theo dõi), `BACKUP_RESTORE_DISASTER_RECOVERY_DESIGN.md` (thiết kế gốc).
Tham chiếu điều khoản Annex 11 dưới đây là định hướng; QA xác nhận số điều khoản trước khi đưa vào hồ sơ validation.

---

## 0. Kết luận ngắn

Phương án hai tầng **đúng hướng và khả thi**, và ít rủi ro hơn nút Restore trên web. Có sáu chỗ cần sửa trước khi đưa vào URS/FS:

1. **Không cần "đồng bộ mốc thời gian" bằng cách đóng băng hệ thống.** MinIO đã bật versioning trên cả ba bucket [ĐÃ KIỂM TRA], nên chỉ cần DB định nghĩa mốc T, còn file thì khôi phục theo phiên bản "tại T". Xem mục 2.2.
2. **`mc mirror` không phải là backup.** Nó sao chép cả xoá và ghi đè, ransomware lan sang bản sao. Cần đích có versioning/Object Lock hoặc snapshot bất biến.
3. **Object Lock COMPLIANCE đang bật trên DEV** (`eqms-gmp-records` 100 năm, `eqms-gmp-revisions` 5 năm) [ĐÃ KIỂM TRA]. COMPLIANCE không gỡ được, kể cả bởi root. Phải quyết định có đúng ý đồ không, và tuyệt đối không áp mode này cho bucket TEST hay bucket dùng cho diễn tập.
4. **SHA-256 của gói backup chỉ chứng minh gói không đổi, không chứng minh restore được.** Bằng chứng Annex 11 cho "dữ liệu khôi phục được" là hồ sơ thử restore định kỳ có kiểm tra sau restore.
5. **Restore làm audit trail trong DB quay về T.** Bản thân sự kiện restore và khoảng dữ liệu mất phải được ghi ở nơi nằm ngoài DB (ledger của agent đã có [ĐÃ KIỂM TRA]) và qua deviation/change control.
6. **Archive Export tạo ra bản sao ngoài hệ thống.** Phải kiểm soát như bản sao kiểm soát: ai xuất, vì sao, mã hoá, hạn dùng, thu hồi, manifest có chữ ký.

Codebase đã có nhiều thứ dùng lại được: WAL archive đang chạy, Maintenance Mode, store scrub, ledger băm dây chuyền, mẫu export batch có SHA-256. Không cần dựng mới từ đầu.

---

## 1. Hiện trạng đã kiểm tra

| Hạng mục | Thực tế trên DEV / trong mã |
|---|---|
| Postgres | `postgres:17-alpine` trong Docker; `wal_level=replica`, `archive_mode=on`, `archive_timeout=300` (5 phút), `archive_command = cp` sang volume `eqms_pg_archive`; archiver 783 file, 0 lỗi |
| Base backup | `docker-compose.pg-maintenance.yml` + `scripts/backup/pg-maintenance.sh`: base backup vật lý hằng tuần (CN 03:00), giữ 14 ngày, sao một bản sang thư mục off-site |
| MinIO | 3 bucket: `eqms-gmp-records` (versioning, lock COMPLIANCE 100 năm), `eqms-gmp-revisions` (versioning, COMPLIANCE 5 năm), `eqms-templates` (versioning, không lock); `mc` có sẵn trong container |
| Cột trỏ file trong DB | `*_storage_bucket` + `*_storage_object_key` ở `document_revisions`, `controlled_copies`, `uncontrolled_copies`, `executed_records`, `controlled_copy_recall_items`, `document_revision_template_lineage`; `object_key` ở `report_artifacts`, `revision_snapshot_history`, `publishing_template_components`, `training_specimen_signatures`; một số bảng dùng `file_path` (đường dẫn cũ) |
| Checksum đã lưu | `document_revisions.source_file_checksum`, `executed_records.checksum`, `controlled_copies.controlled_copy_checksum`, `revision_publishing_metadata.published_pdf_checksum`, `report_artifacts.sha256`, `electronic_signatures.document_checksum_after_sign`... |
| Maintenance Mode | `com.eqms.maintenance.MaintenanceController` (`/system/maintenance/**`, Maintenance Pass, audit `MAINTENANCE_*`) |
| Đối chiếu file | `StoreScrubService` trong agent: so phiên bản trong MinIO với **chỉ mục backup của agent** và checksum ứng dụng đã lưu. Không đối chiếu trực tiếp DB ↔ MinIO độc lập với agent |
| Export có SHA-256 | Mẫu `training_record_export_batches` (người lập + chữ ký, người duyệt + chữ ký, `stored_path`, `sha256`, `size_bytes`) |
| Ledger ngoài DB | `LedgerService` của agent, ghi file băm dây chuyền ở `/backup/ledger` |

---

## 2. Đánh giá và phản biện

### 2.1 Ưu điểm
- Tách trách nhiệm rõ: IT vận hành công cụ chuẩn công nghiệp (pgBackRest có PITR, kiểm checksum, mã hoá, nhiều repo); phần mềm GMP không giữ quyền ghi vào kho backup. Giảm bề mặt tấn công và phạm vi validation phần mềm.
- Không có nút Restore trên web: loại bỏ rủi ro người dùng ghi đè production và rủi ro một tài khoản web bị chiếm quyền gây mất dữ liệu.
- Dashboard + Archive Export phục vụ đúng nhu cầu thanh tra (bằng chứng giám sát, Annex 11 về sao lưu) và liên tục kinh doanh (Annex 11 về business continuity).

### 2.2 "Đồng bộ mốc thời gian" giữa DB và MinIO: cách làm đơn giản hơn

Đề xuất gốc tạo mốc chung cho DB và MinIO. Trong hệ này không cần đóng băng, vì:
- File trong MinIO là bất biến theo phiên bản (versioning bật, lock trên bucket GMP). Một phiên bản đã ghi không bị thay đổi.
- Thứ tự an toàn: **DB định nghĩa T; tập file lấy sau T luôn bao phủ mọi file DB tại T trỏ tới**, với điều kiện ứng dụng ghi file **xong trước khi** commit dòng DB trỏ tới file đó [CHƯA KIỂM TRA: phải xác minh trong `RevisionService`, `ControlledCopyService`, `ExecutedRecord*`, publishing; nếu có chỗ commit DB trước khi upload, chỗ đó là lỗ hổng phải sửa].
- Khi restore: DB về T bằng PITR; MinIO **không cần** quay về T. Chỉ cần đảm bảo mọi khoá mà DB tại T trỏ tới tồn tại (và đúng checksum). File thừa (tạo sau T) vô hại và vẫn có giá trị bằng chứng; ghi chúng vào biên bản, không xoá (lock không cho xoá).
- Nếu cần MinIO đúng tại T (ví dụ khôi phục toàn bộ sang máy mới): dùng versioning để lấy phiên bản mới nhất có `LastModified ≤ T` (`mc cp --rewind T` / `mc mirror --rewind`), không cần snapshot đồng thời.

Kết quả: backup chạy trực tuyến, không gián đoạn nhà máy, không cần maintenance khi sao lưu. Maintenance Mode chỉ cần khi restore.

### 2.3 Lỗ hổng và rủi ro

| # | Vấn đề | Hệ quả | Đề xuất |
|---|---|---|---|
| R1 | `mc mirror` (nhất là có `--remove`/`--overwrite`) | Xoá hoặc mã hoá ở nguồn lan sang bản sao | Đích là MinIO/S3 có versioning + Object Lock, hoặc snapshot bất biến của NAS; dùng bucket replication của MinIO thay cho mirror khi có thể |
| R2 | Object Lock COMPLIANCE 100 năm/5 năm đang bật | Không xoá được kể cả khi hết hạn lưu theo SOP hay khi dọn DEV/TEST; tốn dung lượng vĩnh viễn | [QUYẾT ĐỊNH] chọn COMPLIANCE hay GOVERNANCE theo retention policy đã duyệt; chỉ PROD và đích backup bất biến dùng COMPLIANCE |
| R3 | Object Lock chỉ đặt được khi **tạo** bucket | Bucket PROD tạo sai thì phải tạo lại và chép dữ liệu | Tạo bucket PROD đúng cấu hình ngay từ IQ |
| R4 | SHA-256 trên gói do chính script tạo | Chứng minh gói nguyên vẹn, không chứng minh khôi phục được và không chống người có quyền ghi kho | Manifest ký (khoá tách người giữ), lưu bản manifest ở đích bất biến; thử restore định kỳ là bằng chứng cuối |
| R5 | Dashboard "đọc log từ hạ tầng" | Log do hạ tầng tự báo; log giả hoặc trễ che sự cố | Nguồn độc lập: backend tự đọc `pg_stat_archiver`; cảnh báo khi quá hạn không có báo cáo |
| R6 | Restore quay audit trail về T | Mất dấu vết khoảng T→sự cố, và mất dấu vết chính việc restore | Ghi restore vào ledger ngoài DB + deviation; sau restore nhập lại bản ghi sự kiện restore vào audit trail mới |
| R7 | Khoảng dữ liệu mất (≤ RPO) | Có thể đã phát hành, ký, phân phối tài liệu mà DB không còn | Quy trình đánh giá tác động GMP sau restore; danh sách bản sao kiểm soát/phân phối phát sinh sau T lấy từ mail log, ledger, file thừa trong MinIO |
| R8 | Đồng hồ lệch giữa máy | PITR về T và "file sau T" sai | NTP bắt buộc trên mọi máy, kiểm ở IQ |
| R9 | Khoá mã hoá backup | Mất khoá = mất backup; giữ chung với backup = vô nghĩa | Hai người giữ, cất tách, có trong DR kit |
| R10 | Archive Export | Bản sao ngoài hệ thống có thể bị dùng khi đã hết hiệu lực | Watermark "bản dự phòng – hiệu lực tại thời điểm xuất", hạn dùng, mã hoá zip, nhật ký, thay thế khi có bản mới |
| R11 | Chữ ký điện tử trong bản export | Khi tra cứu offline không kiểm được chữ ký | Đưa vào zip trang manifest chữ ký (người ký, ý nghĩa, thời điểm, checksum trước/sau ký từ `electronic_signatures`) |
| R12 | Bước restore 4 bước thiếu | Thiếu phê duyệt, change control, kiểm sau restore | Bổ sung: yêu cầu có lý do → duyệt → maintenance → kiểm SHA-256 → PITR + kiểm file → **kiểm sau restore** (Flyway version, số dòng, chuỗi audit liên tục, đối chiếu khoá + checksum, mở thử mẫu tài liệu) → mở lại → báo cáo |

### 2.4 Quan hệ với chức năng đang có
Agent hiện tại (`eqms-backup-agent`) đã làm phần lớn tầng 1 bằng code riêng (tự backup DB + object, manifest ký, ledger, restore engine). Phương án mới chuyển phần này sang công cụ hạ tầng. Đây là quyết định đúng nếu IT có năng lực vận hành pgBackRest, nhưng là một **thay đổi lớn cần change control**: giai đoạn 1 chỉ thêm theo dõi, giai đoạn 2 mới gỡ (xem tài liệu giai đoạn 1).

---

## 3. Giải pháp kỹ thuật

### 3.1 Docker hay cài trên OS
**Đề xuất:** giữ Docker Compose cho ứng dụng (như hiện tại), nhưng với PROD:
- **Postgres + pgBackRest:** dựng image `eqms-postgres` từ `postgres:17` (Debian, có gói `pgbackrest`), thay `archive_command` hiện tại bằng `pgbackrest archive-push`. Repo pgBackRest đặt trên NAS (mount vào container). Lịch full/diff do **systemd timer trên host** gọi `docker exec eqms-postgres pgbackrest ...`, không do ứng dụng. Phương án thay thế là cài Postgres trực tiếp trên OS/VM nếu IT quen hơn; quyết định theo năng lực vận hành [QUYẾT ĐỊNH].
- **MinIO:** giữ container; đích backup là một MinIO thứ hai chạy trên NAS (hoặc S3 của NAS) có versioning + Object Lock, nhận **bucket replication**.
- **Script điều phối, kiểm tra:** đặt trong repo ở `scripts/backup/infra/` (cùng chỗ với `pg-maintenance.sh` hiện có), chạy trên host bằng systemd timer. Ứng dụng không chạy script này.

### 3.2 Gắn với Spring Boot an toàn (một chiều, chỉ báo cáo)
- Script hạ tầng **đẩy** báo cáo vào `POST /api/integrations/backup-reports` với token riêng mỗi đích (header `X-Backup-Report-Token`). Nginx giới hạn IP nguồn cho đường này.
- Backend không có quyền đọc/ghi kho backup, không giữ mật khẩu pgBackRest hay khoá mã hoá.
- Backend tự đọc `pg_stat_archiver` để có nguồn độc lập.
- Chi tiết endpoint, bảo mật, cảnh báo: tài liệu giai đoạn 1, mục 3–8.

---

## 4. Sơ đồ luồng dữ liệu

```mermaid
flowchart LR
  subgraph APP[Máy chủ ứng dụng]
    PG[(Postgres eqms-database)]
    MINIO[(MinIO: gmp-records, gmp-revisions, templates)]
    BE[eqms-backend]
    AG[eqms-backup-agent<br/>cảnh báo, ledger]
  end
  subgraph HOST[Host OS - IT vận hành]
    TIMER[systemd timers]
    VERIFY[scripts/backup/infra/verify_backup.py]
  end
  subgraph SAN[SAN]
    SNAP[Snapshot volume]
  end
  subgraph NAS1[NAS 1 - cùng cơ sở]
    R1[pgBackRest repo1]
    M1[(MinIO replica<br/>versioning + lock)]
  end
  subgraph NAS2[NAS 2 - ngoài cơ sở]
    R2[pgBackRest repo2]
    M2[(MinIO replica<br/>versioning + lock)]
  end

  PG -- WAL liên tục: archive-push --> R1
  PG -- WAL liên tục --> R2
  TIMER -- full/diff --> PG
  MINIO -- bucket replication --> M1
  MINIO -- bucket replication --> M2
  SAN -. snapshot .-> SNAP
  TIMER --> VERIFY
  VERIFY -- đọc --> R1
  VERIFY -- đọc khoá + checksum --> PG
  VERIFY -- stat phiên bản --> M1
  VERIFY -- POST báo cáo + token --> BE
  BE -- chuyển tiếp --> AG
  BE -- đọc pg_stat_archiver --> PG
  AG -- cảnh báo in-app / e-mail --> USERS((IT Admin, QA))
```

Luồng restore (do IT thực hiện, có phê duyệt):

```mermaid
sequenceDiagram
  participant QA as QA/Change control
  participant IT as IT Admin
  participant APP as eQMS (Maintenance Mode)
  participant PG as Postgres
  participant MI as MinIO
  QA->>IT: Duyệt yêu cầu restore (lý do, mốc T, deviation)
  IT->>APP: Bật Maintenance Mode (/system/maintenance)
  IT->>IT: Kiểm SHA-256 manifest + pgbackrest verify
  IT->>PG: pgbackrest restore --type=time --target=T
  IT->>MI: Kiểm mọi khoá DB@T có trong MinIO (rewind nếu thiếu)
  IT->>IT: verify_backup.py --post-restore (khoá + checksum + Flyway + số dòng)
  IT->>APP: Mở lại, ghi sự kiện restore vào audit + ledger
  IT->>QA: Báo cáo + hồ sơ thử restore (ký điện tử trên eQMS)
```

---

## 5. Cấu hình mẫu

> Mẫu để IT điều chỉnh; chưa chạy thử. Đường dẫn và tên khớp với DEV hiện tại.

### 5.1 pgBackRest (`/etc/pgbackrest/pgbackrest.conf` trong image `eqms-postgres`)

```ini
[global]
repo1-path=/mnt/nas1/pgbackrest
repo1-retention-full=4
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=<từ secret, không ghi vào repo>
repo2-path=/mnt/nas2/pgbackrest
repo2-retention-full=8
repo2-cipher-type=aes-256-cbc
repo2-cipher-pass=<khác repo1>
process-max=2
compress-type=zst
start-fast=y
archive-async=y
spool-path=/var/spool/pgbackrest
log-level-console=info
log-level-file=detail

[eqms]
pg1-path=/var/lib/postgresql/data
pg1-user=eqms
```

Tham số Postgres (thêm vào `command:` của dịch vụ `postgres`, cạnh `shared_buffers` đã thêm hôm 2026-12-01):

```yaml
command: ["postgres",
  "-c", "shared_buffers=768MB",
  "-c", "shared_preload_libraries=pg_stat_statements",
  "-c", "archive_mode=on",
  "-c", "archive_command=pgbackrest --stanza=eqms archive-push %p",
  "-c", "archive_timeout=60"]
```

`archive_timeout=60` cho RPO ≤ 1–5 phút với WAL; hiện là 300. Bỏ `ALTER SYSTEM` cũ trong `postgresql.auto.conf` khi chuyển, để chỉ còn một nguồn cấu hình.

Lịch trên host (systemd timer): full CN 01:00, diff hằng ngày 01:00, `pgbackrest check` mỗi giờ, `pgbackrest verify` hằng tuần.

### 5.2 MinIO

```bash
# Đích trên NAS (MinIO thứ hai): bucket PHẢI tạo kèm lock ngay từ đầu
mc mb --with-lock nas1/eqms-gmp-records
mc mb --with-lock nas1/eqms-gmp-revisions
mc mb nas1/eqms-templates && mc version enable nas1/eqms-templates
mc retention set --default GOVERNANCE 10y nas1/eqms-gmp-records     # [QUYẾT ĐỊNH] mode + thời hạn theo retention policy

# Nhân bản bucket từ nguồn (giữ nguyên version id, không lan lệnh xoá có version)
mc replicate add local/eqms-gmp-records   --remote-bucket "http://<user>:<pass>@nas1:9000/eqms-gmp-records"   --replicate "existing-objects,metadata-sync"
mc replicate add local/eqms-gmp-revisions --remote-bucket "http://<user>:<pass>@nas1:9000/eqms-gmp-revisions" --replicate "existing-objects,metadata-sync"
mc replicate status local/eqms-gmp-records          # nguồn số liệu "đã nhân bản / còn chờ" cho dashboard
```

Không dùng `--replicate delete,delete-marker`: bản sao không nhận lệnh xoá.

### 5.3 Script kiểm tra toàn vẹn (`scripts/backup/infra/verify_backup.py`)

Phạm vi: (1) SHA-256 manifest của gói/backup set; (2) đối chiếu chéo mọi khoá file mà DB trỏ tới với MinIO, kèm checksum khi DB có lưu; (3) gửi báo cáo lên eQMS.

```python
#!/usr/bin/env python3
"""Kiểm toàn vẹn backup eQMS: manifest SHA-256 + đối chiếu DB <-> MinIO. Chỉ đọc; không sửa DB hay MinIO.
   Chạy: verify_backup.py --dsn ... --minio nas1 --manifest /mnt/nas1/manifests/2026-12-02.json --report-url ... """
import argparse, hashlib, json, os, sys, datetime, urllib.request
import psycopg                      # psycopg 3
from minio import Minio

# Khoá file trong DB [ĐÃ KIỂM TRA 2026-12-02]. (bảng, cột bucket hoặc bucket cố định, cột key, cột checksum hoặc None)
REFERENCES = [
    ("document_revisions", "source_storage_bucket", "source_storage_object_key", "source_file_checksum"),
    ("document_revisions", "fillable_template_storage_bucket", "fillable_template_storage_object_key", "fillable_template_checksum"),
    ("controlled_copies", "controlled_copy_storage_bucket", "controlled_copy_storage_object_key", "controlled_copy_checksum"),
    ("uncontrolled_copies", "uncontrolled_copy_storage_bucket", "uncontrolled_copy_storage_object_key", None),
    ("executed_records", "storage_bucket", "storage_object_key", "checksum"),
    ("controlled_copy_recall_items", "storage_bucket", "storage_object_key", None),
    ("document_revision_template_lineage", "source_storage_bucket", "source_storage_object_key", "source_file_checksum"),
    ("report_artifacts", "bucket", "object_key", "sha256"),
]
# [CHƯA KIỂM TRA] bucket của revision_snapshot_history, publishing_template_components, training_specimen_signatures
# và các cột file_path cũ: xác minh rồi thêm vào danh sách; checksum dạng gì (hex SHA-256 hay khác) cũng phải xác minh.

def sha256_file(path, buf=1 << 20):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(buf):
            h.update(chunk)
    return h.hexdigest()

def check_manifest(manifest_path):
    """manifest: {"files": [{"path": "...", "sha256": "..."}]}, đặt ở đích bất biến, có chữ ký riêng."""
    base = os.path.dirname(manifest_path)
    bad = []
    for item in json.load(open(manifest_path))["files"]:
        if sha256_file(os.path.join(base, item["path"])) != item["sha256"]:
            bad.append(item["path"])
    return bad

def cross_check(dsn, mc, with_content):
    missing, mismatch, checked = [], [], 0
    with psycopg.connect(dsn, options="-c default_transaction_read_only=on") as conn:
        for table, bcol, kcol, ccol in REFERENCES:
            cols = f"{bcol}, {kcol}" + (f", {ccol}" if ccol else "")
            for row in conn.execute(f"select {cols} from {table} where {kcol} is not null"):
                bucket, key = row[0], row[1]
                checked += 1
                try:
                    mc.stat_object(bucket, key)
                except Exception:
                    missing.append(f"{table}:{bucket}/{key}")
                    continue
                if with_content and ccol and row[2]:
                    h = hashlib.sha256()
                    with mc.get_object(bucket, key) as r:
                        for chunk in r.stream(1 << 20):
                            h.update(chunk)
                    if h.hexdigest() != row[2].lower():
                        mismatch.append(f"{table}:{bucket}/{key}")
    return checked, missing, mismatch

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--dsn", required=True)                 # tài khoản chỉ đọc, ví dụ eqms_backup_ro (đã có trên DEV)
    p.add_argument("--minio-endpoint", required=True)
    p.add_argument("--manifest")
    p.add_argument("--with-content", action="store_true")  # băm lại nội dung: chậm, chạy hằng tuần hoặc sau restore
    p.add_argument("--target", required=True)              # mã đích trong external_backup_target
    p.add_argument("--report-url")
    a = p.parse_args()
    started = datetime.datetime.now(datetime.timezone.utc)
    mc = Minio(a.minio_endpoint, access_key=os.environ["VERIFY_MINIO_KEY"], secret_key=os.environ["VERIFY_MINIO_SECRET"], secure=True)
    bad_manifest = check_manifest(a.manifest) if a.manifest else []
    checked, missing, mismatch = cross_check(a.dsn, mc, a.with_content)
    ok = not (bad_manifest or missing or mismatch)
    report = {"targetCode": a.target, "kind": "VERIFY", "result": "SUCCESS" if ok else "FAILED",
              "startedAt": started.isoformat(), "finishedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
              "details": {"referencesChecked": checked, "missing": missing[:100], "checksumMismatch": mismatch[:100],
                          "manifestMismatch": bad_manifest[:100]}}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if a.report_url:
        req = urllib.request.Request(a.report_url, data=json.dumps(report).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "X-Backup-Report-Token": os.environ["BACKUP_REPORT_TOKEN"]})
        urllib.request.urlopen(req, timeout=30)
    sys.exit(0 if ok else 2)

if __name__ == "__main__":
    main()
```

Khi chạy sau restore, trỏ `--dsn` vào DB đã restore và `--minio-endpoint` vào MinIO sẽ dùng; bổ sung kiểm Flyway (`select max(version) from flyway_schema_history where success`) và số dòng bảng chính so với manifest.

---

## 6. Bảng, API, vị trí file khớp codebase

### 6.1 Dashboard giám sát
Theo tài liệu giai đoạn 1, gọn lại:

| Loại | Tên | Nơi |
|---|---|---|
| Bảng | `external_backup_target`, `external_backup_report`, `external_restore_test` | DB điều khiển agent, `eqms-backup-agent/src/main/resources/db/control/V39__external_backup_monitoring.sql` (V38 là bản mới nhất hiện có) |
| Quy tắc cảnh báo | `EXT_BACKUP_STALE`, `EXT_BACKUP_FAILED`, `EXT_RPO_EXCEEDED`, `EXT_WAL_ARCHIVE_FAILING`, `EXT_NO_OFFSITE_COPY`, `EXT_RESTORE_TEST_OVERDUE`, `EXT_VERIFY_FAILED` | cùng migration, theo mẫu V37 |
| API nhận báo cáo | `POST /api/integrations/backup-reports` | `eqms-backend/.../controller/BackupReportIntakeController.java` → agent `POST /internal/external-reports` |
| API màn hình | `GET /backup-restore/monitoring/status`, `GET /backup-restore/monitoring/reports`, `GET/POST /backup-restore/monitoring/targets`, `POST /backup-restore/monitoring/targets/{code}/token`, `GET/POST /backup-restore/restore-tests` | `BackupMonitoringController.java` |
| Quyền | `backup.module.view` (xem), `backup.admin.monitoring.manage` (đích, token), `backup.restore_test.record`, `backup.restore_test.approve` | migration backend kế tiếp + `eqms/src/features/settings/permissionCatalog.ts` |
| UI | `BackupMonitoringView.tsx`, `RestoreTestsView.tsx`, `MonitoredTargetsView.tsx` | `eqms/src/features/backup-restore/views/` (cạnh `BackupsView`, `ProductionRestoresView` hiện có) |
| Script | `verify_backup.py`, `report_backup.sh`, `pgbackrest.conf.example`, `systemd/*.timer` | `scripts/backup/infra/` |

Trường báo cáo `external_backup_report.details` lưu JSON thô (gồm SHA-256 manifest) để hiện cho thanh tra.

### 6.2 Archive Export (gói hồ sơ độc lập)
Theo mẫu `training_record_export_batches` đã có (lập + ký, duyệt + ký, `sha256`, `size_bytes`, `stored_path`):

```sql
-- eqms-backend/src/main/resources/db/migration/V9xx__archive_exports.sql   (số do Flyway kế tiếp lúc làm; ngày 2026-12-02 mới nhất là V913, phiên khác cũng đang thêm migration)
CREATE TABLE archive_export_batches (
    id                    UUID PRIMARY KEY,
    export_number         VARCHAR(40)  NOT NULL UNIQUE,   -- số theo Object Numbering, không hiện UUID
    scope_type            VARCHAR(40)  NOT NULL,          -- EFFECTIVE_SOP_SET | DOCUMENT | EVENT (mã máy, không dùng chữ hiển thị)
    scope_filter          JSONB        NOT NULL,          -- loại tài liệu, phòng ban, mã tài liệu...
    reason                TEXT         NOT NULL,
    status                VARCHAR(30)  NOT NULL,          -- REQUESTED | APPROVED | GENERATING | READY | FAILED | WITHDRAWN | EXPIRED
    requested_by          UUID NOT NULL REFERENCES app_users(id),
    requested_signature_id UUID REFERENCES electronic_signatures(id),
    approved_by           UUID REFERENCES app_users(id),
    approved_signature_id UUID REFERENCES electronic_signatures(id),
    reject_reason         TEXT,
    item_count            INTEGER,
    stored_bucket         VARCHAR(120),
    stored_object_key     VARCHAR(500),
    sha256                VARCHAR(64),
    size_bytes            BIGINT,
    valid_until           TIMESTAMPTZ,                    -- hạn dùng bản dự phòng
    generated_at          TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE archive_export_items (
    batch_id     UUID NOT NULL REFERENCES archive_export_batches(id),
    seq          INTEGER NOT NULL,
    object_type  VARCHAR(40) NOT NULL,                    -- theo audit object registry
    object_id    UUID NOT NULL,
    path_in_zip  VARCHAR(500) NOT NULL,
    sha256       VARCHAR(64) NOT NULL,
    PRIMARY KEY (batch_id, seq)
);
CREATE TABLE archive_export_downloads (                   -- mỗi lần tải là một sự kiện, phục vụ thu hồi
    id UUID PRIMARY KEY, batch_id UUID NOT NULL REFERENCES archive_export_batches(id),
    downloaded_by UUID NOT NULL REFERENCES app_users(id), downloaded_at TIMESTAMPTZ NOT NULL DEFAULT now(), purpose TEXT
);
```

API (`ArchiveExportController`, gốc `/archive-exports`):
- `GET /archive-exports` (lọc, phân trang máy chủ), `GET /archive-exports/{number}`
- `POST /archive-exports` (yêu cầu + ký), `POST /archive-exports/{number}/approve` / `reject` (ký)
- `GET /archive-exports/{number}/download` (ghi `archive_export_downloads`), `POST /archive-exports/{number}/withdraw`

Nội dung zip: PDF hiệu lực đã ký (từ `revision_publishing_metadata`), file đính kèm, audit trail của từng đối tượng (CSV + PDF), trang manifest chữ ký từ `electronic_signatures`, `MANIFEST.json` (đường dẫn + SHA-256 từng file), `MANIFEST.json.sig`, `README` nói rõ "bản dự phòng, chỉ để tra cứu khi hệ thống ngừng; hiệu lực tại thời điểm xuất; hết hạn ngày ...". Watermark trên mỗi PDF qua cơ chế watermark hiện có. Sinh nền bằng job bất đồng bộ (giống export training), không trong request.

Quyền đề xuất: `archive_export.request`, `archive_export.approve`, `archive_export.download` [QUYẾT ĐỊNH: QA duyệt].

---

## 7. Quyết định cần chốt

| ID | Câu hỏi | Đề xuất |
|---|---|---|
| BR-10 | Đẩy báo cáo hay đọc file trên NAS | Đẩy |
| BR-11 | RPO DB / MinIO | DB ≤ 5 phút (`archive_timeout=60`, WAL async), MinIO gần như liên tục (replication); QA xác nhận |
| BR-17 | Object Lock COMPLIANCE hay GOVERNANCE, thời hạn | Theo retention policy đã duyệt; COMPLIANCE chỉ cho PROD và đích bất biến |
| BR-18 | Postgres trong Docker có pgBackRest hay cài trên OS | Docker + image có pgBackRest, nếu IT không có lý do khác |
| BR-19 | Phạm vi Archive Export đợt đầu | Bộ SOP hiệu lực; hồ sơ sự kiện/lô sau |
| BR-20 | Hạn dùng và mã hoá gói export | 90 ngày, zip mã hoá AES, mật khẩu gửi riêng |

## 8. Chưa kiểm tra
- Thứ tự ghi file MinIO và commit DB trong từng luồng (điều kiện của mục 2.2).
- Bucket và định dạng checksum của `revision_snapshot_history`, `publishing_template_components`, `training_specimen_signatures`, các cột `file_path` cũ.
- pgBackRest chạy được trong image Postgres hiện tại (alpine không có gói chính thức; cần đổi sang Debian).
- MinIO replication sang NAS cụ thể của dự án; hiệu năng băm lại toàn bộ nội dung.
- Không cấu hình hay script nào ở đây đã được chạy; tất cả là mẫu.
