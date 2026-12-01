# Kế hoạch: màn hình Chi tiết Đánh giá tác động Tài liệu (2026-12-01)

Trạng thái: **đã duyệt và đã làm xong trên DEV (2026-12-01), chưa commit**. Kết quả và phần còn mở: DEC-TRAINING-2026-12-01-02 trong DECISION_LOG; ảnh chụp: `eqms-backend/docs/validation/evidence/training_2026_11_30/impact_detail_ui/`. Chỉ thêm một màn đọc; hộp thoại đánh giá, hộp thoại danh sách nhân viên giữ nguyên.

## 1. Dữ liệu lịch sử đã kiểm (nguồn: mã nguồn + DB DEV)

| Thông tin | Lưu ở đâu | Có lịch sử đầy đủ? |
|---|---|---|
| Các lần đánh giá (kết quả, Work Position, lý do, ai, lúc nào, chữ ký) | `training_impact_assessments`, mỗi lần một dòng mới, trigger DB cấm sửa/xoá (V637) | **Có.** Nhưng `context()` chỉ trả 5 dòng mới nhất, thiếu chữ ký/tên Work Position đã chọn tại thời điểm đó chưa hiển thị |
| Các lần gửi danh sách cho Kiểm soát Tài liệu | `training_list_submissions`, ảnh chụp bất biến có hash và chữ ký (V889) | **Có**, chưa có API đọc |
| Danh sách nhân viên đang làm việc | `training_required_people` (sửa được) | **Không, sẽ thêm** ảnh chụp mỗi lần đánh giá lại (mục 3.2). Trước đó chỉ còn trong Nhật ký kiểm toán (`TRAINING_REQUIRED_PEOPLE_CHANGED`) |
| Ai thêm/bỏ ai, lý do | Nhật ký kiểm toán (DEV: 333 sự kiện đánh giá, 59 lần gửi, 75 lần đổi danh sách) | Có, nhưng ở dạng nhật ký chung |

DEV hiện mỗi dòng phân phối chỉ có 1 lần đánh giá (204 dòng, tối đa 1), nên tab lịch sử sẽ chưa có nhiều dữ liệu để xem thử cho tới khi có đánh giá lại.

Kết luận: lịch sử đánh giá và lịch sử gửi danh sách đã có sẵn và bất biến. Chỉ cần **một bảng mới** cho ảnh chụp danh sách làm việc (chủ sở hữu chọn chụp lại, mục 3.2).

## 2. Đề xuất

### Route
`/training-management/document-impact-assessment/:distributionId` (id của dòng phân phối, không hiện UUID cho người dùng: dùng Mã tài liệu + Bộ phận làm tiêu đề).
- Quyền xem: `training.matrix.view` hoặc `manage`, và dòng thuộc bộ phận của mình hoặc người xem có `training.scope.all` (mục 3.1).
- Tiêu đề trang: "Chi tiết Đánh giá tác động Tài liệu" (đúng quy ước tên chức năng + "Chi tiết"). Breadcrumb: Quản lý Đào tạo > Chương trình Đào tạo > Đánh giá tác động Tài liệu > chi tiết.
- Dòng trong danh sách: bấm Mã tài liệu để mở; thêm mục menu "Xem chi tiết".
- Thông báo/email "chờ đánh giá" trỏ thẳng tới route này.

### API (đều chỉ đọc, thêm vào TrainingFollowUpController)
| Method + đường dẫn | Trả về |
|---|---|
| `GET /training/impact-lines/{id}` (có sẵn, mở rộng) | thêm: trạng thái dòng (`nextAction`, `listPending`, đã gửi chưa), cờ `canAssess`, `canSendList` |
| `GET /training/impact-lines/{id}/assessments?page&limit` (mới) | mọi lần đánh giá, mới nhất trước: kết quả, tên Work Position đã chọn, lý do, người đánh giá, thời gian, có chữ ký không (không lộ UUID) |
| `GET /training/impact-lines/{id}/submissions?page&limit` (mới) | các lần gửi: người gửi, thời gian, số nhân viên, hash (rút gọn); `…/submissions/{sid}` trả danh sách nhân viên của ảnh chụp |
| `GET /training/impact-lines/{id}/required-people` (có sẵn) | danh sách đang làm việc, dùng lại cho tab Nhân viên |
| Nhật ký kiểm toán | dùng lại tab Audit đang có theo đối tượng Tài liệu, lọc hành động training; không viết API mới |

Không đổi `assess()`, `submit()`. Nếu `context()` cần sửa thì chạy GitNexus impact trước khi sửa (nó được gọi sau `assess()`).

### Các tab
1. **Tổng quan**: tài liệu, bản sửa đổi, Mã đào tạo, bộ phận, kết quả đánh giá hiện tại và Work Position, ma trận hiệu lực, trạng thái (nhãn theo `statusColors`), nút hành động.
2. **Nhân viên cần đào tạo**: danh sách đang làm việc (Email, Vị trí công việc, Nguồn "Theo vị trí" / "Thêm thủ công"); chỉ đọc ở đây, sửa vẫn qua hộp thoại cũ.
3. **Lịch sử đánh giá**: bảng phân trang từ `assessments`, mỗi dòng nói rõ chữ ký.
4. **Lần gửi danh sách**: bảng phân trang từ `submissions`, bấm vào xem danh sách nhân viên tại thời điểm gửi.
5. **Nhật ký kiểm toán**: tab Audit có sẵn của dự án (theo quyền riêng của nó).

Phân trang, tìm kiếm ở phía server như mọi bảng khác; không dùng `<table>` thuần.

### Nút hành động trên màn
"Đánh giá tác động / Đánh giá lại", "Gửi danh sách nhân viên cần đào tạo", "Xem Hoạt động Đào tạo": mở lại đúng các hộp thoại/màn hiện có, hiện theo `canAssess` / `canSendList` do server trả. Quyền thật vẫn do server kiểm khi bấm; UI chỉ là gợi ý.

## 3. Quyết định của chủ sở hữu (2026-12-01) và cách thực hiện

1. **Quyền xem chi tiết có hai mức, dùng chọn mức của Access Profile.** Màn Training Management trong `RecordVisibilityForModule` đã có sẵn đúng hai mức: "Bộ phận của người đó" (mặc định) và "Tất cả bộ phận" (quyền `training.scope.all`). **Không tạo quyền mới.** Chủ sở hữu bật mức "Tất cả bộ phận" cho profile của Kiểm soát Tài liệu (DCO), đó là việc cấu hình trong màn Access Profile, không hard code theo tên profile.
   - **Danh sách:** mọi người có quyền xem (`training.matrix.view` / `manage`) thấy các dòng của **mọi bộ phận**, chỉ đọc. Dòng của bộ phận khác không có mục hành động và không mở được chi tiết.
   - **Chi tiết:** chỉ mở được khi dòng thuộc bộ phận của mình, hoặc có `training.scope.all`. Server kiểm (`requireScope`), người gõ thẳng đường dẫn cũng bị từ chối với `TRAINING_SCOPE_DENIED`.
   - **Hệ quả cần biết:** hiện danh sách cũng đang bị chặn theo bộ phận (`department()` gọi `requireScope`), nên "bộ phận khác thấy dòng trong danh sách" là **hành vi mới**, phải thêm vào code (bộ lọc Bộ phận mặc định là bộ phận mình, chọn bộ phận khác được xem chỉ đọc) và là phơi bày thêm thông tin (số tài liệu, tên, trạng thái đào tạo của bộ phận khác). Ghi DECISION_LOG.
2. **Chụp lại danh sách mỗi lần đánh giá lại.** Thêm bảng bất biến `training_required_people_history` (trigger cấm sửa/xoá như `training_list_submissions`): trước khi `assess()` thay danh sách, ghi ảnh chụp danh sách đang có (người, nguồn, lý do thêm, ai thêm) gắn với lần đánh giá mới. Chỉ ghi khi danh sách đang có dòng. Tab "Lịch sử đánh giá" mở được ảnh chụp của từng lần. Cần một migration (V909 đã có, dùng số tiếp theo còn trống lúc làm, kiểm lại vì cây làm việc có nhiều người cùng sửa).
3. **Lý do ký "Không cần đào tạo" hiển thị trên tab Lịch sử** cho mọi người xem được màn chi tiết.

## 4. Kiểm thử và bằng chứng

- Java: API assessments/submissions trả đúng thứ tự, phân trang; người ngoài phạm vi bộ phận bị 403; không xuất hiện UUID trong trường hiển thị.
- Frontend (vitest): tab theo quyền, nút hành động theo cờ server, tiêu đề/breadcrumb, mở từ danh sách và từ thông báo.
- Playwright trên DEV: mở chi tiết của dòng đã đánh giá hai lần (tạo bằng script), đối chiếu số dòng lịch sử với DB; một tài khoản bộ phận khác bị chặn.
- Chạy `detect_changes` trước khi commit; ghi một bản ghi thay đổi theo `08_ONE_CHANGE_RECORD_TEMPLATE.md` (lưu ý: tài liệu assurance trong repo từng thiếu, kiểm trước).

## 5. Thứ tự làm đề xuất
API đọc + test → màn Tổng quan và tab Nhân viên → tab Lịch sử và Lần gửi → tab Audit → liên kết từ danh sách và thông báo → kiểm DEV.
