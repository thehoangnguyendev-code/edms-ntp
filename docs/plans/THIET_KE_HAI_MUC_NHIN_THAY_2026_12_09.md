# Thiết kế ngắn: hai mức nhìn thấy cho mọi profile (09/12/2026)

Trạng thái: **chờ chủ hệ thống duyệt**. Chưa sửa code hay dữ liệu. Căn cứ: [báo cáo phân quyền](DE_XUAT_PHAN_QUYEN_TOAN_HE_THONG_2026_12_09.md).

Cập nhật 09/12/2026: đã thêm mục 9 (quyết định đã chốt trên trang kế hoạch). Phần thiết kế hai mức nhìn thấy **vẫn chờ duyệt**; chưa sửa code hay dữ liệu.

## 1. Mục đích

Chủ hệ thống muốn mọi profile chỉ có **hai lựa chọn** về nhìn thấy, dễ giải thích cho người dùng và QA:

| | Lựa chọn 1: Xem tất cả | Lựa chọn 2: Chỉ của mình |
| --- | --- | --- |
| Thấy | Mọi bản ghi của module | Bản ghi có tên mình trong luồng (Training: thêm phòng ban của mình) |
| Thao tác | Chỉ bước có tên mình | Chỉ bước có tên mình |

Lựa chọn 1 dành cho DCO, Admin, Quality Manager, Production Manager… Việc điều hành (Publish, phân phối, thu hồi, Obsolete) vẫn do quyền riêng quyết định, không thuộc hai lựa chọn này (quyết định 07/11).

## 2. Hiện trạng

| Module | Hiện có | Khớp hai lựa chọn? |
| --- | --- | --- |
| Document Control | Có tên / phòng ban / tất cả | Gần: thừa mức "phòng ban", không ai dùng |
| Training | Phòng ban / tất cả (`training.scope.all` cho cả xem lẫn thao tác) | **Chưa**: không có "xem tất cả mà không thao tác" |
| Reports, Online Records | Của mình / tất cả | Khớp |
| Còn lại | Không có luồng, có quyền thì vào | Không áp dụng |

## 3. Phạm vi

**Làm**
1. Document Control: bỏ mức "phòng ban".
2. Training: thêm quyền **chỉ xem tất cả phòng ban**, tách khỏi quyền thao tác.
3. Training: danh sách Training Activities hiện cả hoạt động có tên mình ở phòng khác.
4. Màn Access Profile: mỗi module hiện đúng hai lựa chọn.

**Không làm**
- Không đổi luật thao tác (quyền + quan hệ + trạng thái) và Workflow Authorization.
- Không đổi mã của Knowledge Base, Reports, Online Records. Knowledge Base chỉ cần **cấu hình** chế độ Sharing (quyết định D9), không sửa code.
- Không gán lại profile cho người cụ thể (việc cấu hình, làm sau khi duyệt bảng profile).
- Các lỗ hổng khác trong báo cáo (danh sách người dùng, `prompt-specs`, Permission Set, quyền thừa) tách thành thay đổi riêng.

**Điều không được xảy ra:** người chọn "Xem tất cả" thao tác được trên bản ghi không có tên mình.

## 4. Các cách làm đã cân nhắc

| Cách | Đánh đổi |
| --- | --- |
| **A. Thêm quyền mới `training.scope.view_all` chỉ để xem (chọn)** | Không đổi hành vi của 7 người đang giữ `training.scope.all`. Phải duyệt từng chỗ đọc. |
| B. Đổi `training.scope.all` thành chỉ xem, thêm quyền thao tác mới | 7 người hiện có sẽ mất quyền thao tác ngầm. Rủi ro cao. |
| C. Giữ nguyên Training | Không đạt mục đích. |

## 5. Thiết kế

**Document Control**
- Bỏ quyền `documents.document.view_department` (không ai giữ) và nhánh xử lý tương ứng. Migration xóa quyền; chỉ chạy khi không profile nào còn chứa nó.
- Ô chọn trên Access Profile còn hai giá trị: có tên trong luồng, xem tất cả. Mức "chưa đủ" (INCOMPLETE) giữ như cảnh báo.
- Quyền "xem tất cả" vẫn cho nhập tài liệu giấy vào phòng khác (quyết định 17/11); giữ nguyên.

**Training**
- Quyền mới `training.scope.view_all`. Lựa chọn 1 của Training trên Access Profile cấp quyền này.
- `TrainingAccess` thêm hai hàm đọc (`readsAllDepartments`, `inReadScope`), **không đổi hàm cũ**. Chỗ **đọc** (danh sách, chi tiết, tệp, báo cáo) chuyển sang hàm đọc. Chỗ **thao tác** và nút (capabilities) giữ `inScope`.
- `training.scope.all` vẫn hoạt động cho người đang giữ. Không còn hiện trên Access Profile; chủ hệ thống rà lại sau (đề xuất của tôi).
- Danh sách hoạt động: thêm điều kiện "có tên trong luồng" (giảng viên, người phê duyệt, người chốt danh sách, người chuẩn bị danh sách), cùng điều kiện với `namedInActivityFlow`.
- Lựa chọn 2 của Training = phòng ban của mình + bản ghi có tên mình (đề xuất của tôi vì ma trận, yêu cầu, tuân thủ không có luồng; chủ hệ thống đã đồng ý).

## 6. Kiểm chứng

- Test phủ định: người có `training.scope.view_all` mở được bản ghi phòng khác nhưng bị từ chối khi tổ chức, ký, hủy, nhập kết quả.
- Test: người được ghi tên nhưng khác phòng thấy hoạt động trong danh sách; người không liên quan thì không.
- Test: Document Control sau khi bỏ mức phòng ban, người chọn "có tên" và "xem tất cả" thấy đúng như trước.
- Chạy thật trên DEV bằng hai tài khoản (một xem tất cả, một chỉ của mình) cho Document Control và Training.
- Bản ghi thay đổi theo mẫu `08_ONE_CHANGE_RECORD_TEMPLATE`, mục Decision Log mới.

## 7. Rủi ro và việc chuẩn bị

- GitNexus báo `TrainingAccess` mức CRITICAL (2.801 chỗ phụ thuộc gián tiếp). Vì vậy chỉ **thêm** hàm mới, chuyển từng chỗ đọc, chạy impact trước mỗi lần sửa và `detect_changes` trước commit.
- Phải rà từng chỗ gọi `allDepartments`, `inScope`, `requireScope` (khoảng 60 chỗ trong 30 file Training) để phân loại đọc hay thao tác. Chỗ nào lẫn cả hai thì giữ cách cũ và ghi vào bản ghi thay đổi.
- Thứ tự: Document Control (nhỏ) → Training (vừa). Có thể duyệt và làm từng phần.

## 8. Giao cho người làm quyết

- Tên hiển thị hai lựa chọn trên Access Profile (theo tên menu, tiếng Việt theo thuật ngữ SOP).
- Cách phân loại từng chỗ đọc/thao tác trong Training, theo nguyên tắc ở mục 5.

## 9. Quyết định đã chốt có liên quan (09/12/2026)

Nguồn: [trang kế hoạch](https://claude.ai/artifact/2sktVAt6wpLB5ePsrpMWfv), mục 10.

| Quyết định | Ảnh hưởng đến thiết kế này |
| --- | --- |
| D2: luật GMP trọng yếu bị khóa | Hai mức nhìn thấy không được làm lỏng luật tách nhiệm vụ; người ở mức 1 vẫn không thao tác ngoài tên mình |
| D4: Production Manager, Training mức 2 | Hồ sơ mới dùng lựa chọn 2 của Training |
| D5: tách `documents.workspace.manage` | Chỗ đọc của Document Control không phụ thuộc quyền này; không gộp lại |
| D9: Knowledge Base Sharing, mặc định ẩn | Người có tên trong luồng vẫn thấy tài liệu ở Document Control; chỉ khu vực đọc tài liệu hiệu lực theo chia sẻ của trưởng bộ phận và đơn vị |
| D13: toàn bộ module, tuần tự | Document Control rồi Training làm trước theo mục 7; module khác sau |

Thứ tự thực hiện chung: bước 1 (vá lỗ hổng, dọn quyền) và bước 3 (gỡ ràng buộc ngầm) trước thay đổi này, vì chúng không phụ thuộc hai mức nhìn thấy.
