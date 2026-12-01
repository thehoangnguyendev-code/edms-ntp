# Kế hoạch: Distribution List thay ô Requires Training, và đào tạo tài liệu theo SOP.0003.02

**Viết cho:** chủ dự án (người giữ vai QA) để tick chọn phương án. **Lập:** 2026-11-28.
**Căn cứ:** toàn bộ chữ SOP.0003.02 (mục 3, 4, 5.1, 5.3.1 đến 5.3.11 và lưu đồ 5.2), lời mô tả quy trình mới của chủ dự án ngày 2026-11-28, mã nguồn hiện tại (Document Control và Training), Decision Log.
**Trạng thái (2026-11-28):** đã làm theo các phương án ★, D4 theo quyết định của chủ dự án (Document Control xác nhận hoàn tất). Bằng chứng: `eqms-backend/docs/validation/evidence/training_2026_11_28/` (e2e_distribution.py 59/59, ảnh D01 đến D10); ghi nhận ở DEC-TRAINING-2026-11-28-04. Còn mở: xem mục "Not verified / open" của quyết định đó. Đây không phải phê duyệt GMP.

Cách đánh dấu: mỗi câu hỏi ở mục 6 tick **một** ô (☑). ★ là phương án tôi khuyến nghị. Câu bỏ trống thì tôi không làm phần đó.

---

## 1. Quy trình mới, như chủ dự án mô tả

1. DCO tạo tài liệu. Tab **General Information** chỉ xác định tài liệu **thuộc bộ phận nào** (bộ phận chịu trách nhiệm). Ô **Requires Training** và tab Training Information ở giai đoạn tạo **bị bỏ**.
2. Tab mới **Distribution List**: DCO tick các Department mà tài liệu phải phân phối tới.
3. Hệ thống báo cho **trưởng phòng** của từng Department được tick: tài liệu này cần đánh giá tác động ở **Document Impact Assessment**.
4. Mỗi trưởng phòng làm ba việc: (1) đánh giá tác động và cập nhật ma trận; (2) xây dựng và triển khai yêu cầu đào tạo; (3) gửi danh sách người đã học cho QA ngay trong ngày học.
5. Trưởng phòng gửi danh sách nhân viên cần đào tạo về **QA, ở đây là DCO**, nói chung **trước giai đoạn Pending Training** của revision.

## 2. SOP.0003.02 nói gì, đọc từng điều khoản

| Điều | SOP nói | Ý nghĩa cho thiết kế |
|---|---|---|
| 3 (trách nhiệm) | Trưởng ĐVLQ lập ma trận của bộ phận mình, thực hiện đào tạo ban đầu và đột xuất của đơn vị mình, đào tạo các tài liệu liên quan tại đơn vị hoặc phân công, lập bản giao việc. Nhân viên QA được phân công **chuẩn bị danh sách nhân sự tham gia và cấp mã đào tạo**. Trưởng phòng QA phê duyệt ma trận toàn nhà máy. QM phê duyệt yêu cầu đào tạo. | Người làm việc đào tạo tài liệu ở bộ phận là **trưởng đơn vị**. Không có chức danh DCO trong SOP.0003. |
| 5.1 | Người ký tên trên tài liệu được xem là đã được đào tạo ban đầu về tài liệu. Giảng viên là người soạn, kiểm tra, phê duyệt tài liệu hoặc trưởng bộ phận, giám sát viên đã được đào tạo SOP đó. | Hệ thống đã ghi hồ sơ cho người ký. Giữ nguyên. |
| 5.1.3 | Tài liệu mới hoặc nâng version: **nên** hoàn thành đào tạo trong **10 ngày** kể từ ngày phê duyệt tài liệu. | "Số ngày đào tạo" là **một số của hệ thống** (Training Properties), không phải thứ DCO nhập cho từng tài liệu. |
| 5.1.4 | **Trước mỗi hoạt động đào tạo** phải cấp mã TRN/DC/YY-XXX; DC là mã bộ phận tổ chức. | Mã chỉ cấp khi có một hoạt động đào tạo thật. Tài liệu không cần đào tạo thì **không** có mã. |
| 5.3.1 | Khi ban hành mới tài liệu **cấp 1, 2, 3**: bộ phận chịu trách nhiệm **và các bộ phận liên quan** phải đánh giá tác động đào tạo, xác định các vị trí cần đào tạo và cập nhật ma trận **trước khi** xây dựng và triển khai yêu cầu đào tạo. | Đây là gốc của Distribution List: "các bộ phận liên quan" do DCO chọn. Đánh giá là **bắt buộc** với cấp 1 đến 3, không phải thứ DCO quyết bằng một ô tick. |
| 5.3.1 | Có thể **không** yêu cầu đào tạo: (a) tài liệu cấp 4, trừ khi có quy định khác hoặc đánh giá cho thấy cần; (b) trường hợp xác định không cần đào tạo **dựa trên đánh giá tác động trong quy trình Kiểm soát thay đổi** (chỉ định dạng, bố cục, lỗi chính tả, biên tập). | Người quyết "không cần" là **đánh giá** (của bộ phận, hoặc của Kiểm soát thay đổi), không phải DCO lúc tạo. Phần mềm **chưa có khái niệm "cấp tài liệu"** và chưa có module Kiểm soát thay đổi (chưa kiểm tra mọi chỗ; xem mục 8). |
| 5.3.2 | Phiếu yêu cầu đào tạo (APD.0118, do QA lập) chỉ áp dụng cho đào tạo **định kỳ** hằng năm và đào tạo tài liệu **sau rà soát định kỳ**. Các hình thức khác **không** cần phiếu. | Đào tạo khi ban hành SOP mới **không** đi qua Training Requirement. Phần "Xây dựng yêu cầu đào tạo" trong 3 việc của chủ dự án = nội dung và kế hoạch của buổi đào tạo, không phải phiếu APD.0118. |
| 5.3.3 | Đơn vị tổ chức cấp mã theo FRM.0044. Đào tạo ban đầu và định kỳ: **QA** cấp mã và tổ chức. Đào tạo đột xuất: bộ phận phát sinh nhu cầu cấp mã và tổ chức. **Ví dụ: khi ban hành SOP mới, bộ phận ban hành SOP tổ chức đào tạo cho các bộ phận liên quan.** | Tổ chức đào tạo tài liệu mới = bộ phận chịu trách nhiệm tài liệu. Khớp với code hiện nay (đơn vị tổ chức là bộ phận của tài liệu). |
| 5.3.4 | Danh sách tham gia (APD.0117) lập và **thông báo cho người tham gia trước buổi đào tạo**; đơn vị tổ chức phối hợp đơn vị liên quan; danh sách gồm **tất cả nhân viên thuộc phạm vi đào tạo, kể cả người đang vắng** (thai sản, nghỉ phép...). Tự đọc: APD.0108. | Danh sách người **phải học** có trước buổi học, do bộ phận lập từ phạm vi đào tạo (= vị trí trong ma trận). Hệ thống đã giữ người vắng trong danh sách. |
| 5.3.5 | Giảng viên chuẩn bị nội dung và bài kiểm tra (APD.0009); **dùng đúng tài liệu đã duyệt**; trưởng đơn vị liên quan và trưởng phòng QA xem xét và phê duyệt nội dung. | Nội dung đào tạo dùng bản **đã duyệt**, nên buổi học thật xảy ra **sau khi tài liệu được phê duyệt**. Chuẩn bị (đánh giá, ma trận, danh sách, soạn nội dung) có thể làm trước. |
| 5.3.6 | Chuẩn bị (báo HCNS, thiết bị, thông báo học viên và giảng viên). Thực hiện: tài liệu **lần đầu (v01)**, đơn vị soạn thảo đào tạo cho đơn vị mình **và các đơn vị liên quan**; **nâng version**, trưởng đơn vị liên quan đào tạo cho **đơn vị mình**. Sau đào tạo, đơn vị tổ chức gửi **danh sách người tham gia đào tạo cho QA**; với tài liệu mới hoặc nâng version phải gửi **ngay trong ngày thực hiện đào tạo** để cập nhật ngày hoàn thành trên phần mềm. | Đây chính là việc (3) của chủ dự án. Hệ thống đã có bước "gửi cho QA" và báo "hôm nay phải gửi / trễ". |
| 5.3.7 | Đánh giá theo phương pháp (test 70%, tự đọc ký APD.0108...). Người vắng: ghi Vắng, lập danh sách riêng cho buổi bù (mã có hậu tố a, b...). Sau đánh giá, đơn vị tổ chức gửi **kết quả cho QA trong 7 ngày làm việc** (APD.0014). | Hai hạn khác nhau: danh sách người tham gia **trong ngày** (5.3.6), kết quả đánh giá **7 ngày làm việc** (5.3.7). Đã có trong hệ thống. |
| 5.3.8 đến 5.3.11 | Bản giao việc, chữ ký mẫu, hồ sơ cá nhân (QA giữ, 10 năm), chuyển vị trí. | Không thuộc đào tạo tài liệu khi ban hành. Không đổi trong kế hoạch này. |
| Lưu đồ 5.2 | "Ban hành SOP mới" đi từ ma trận **thẳng** tới cấp mã đào tạo (bộ phận), không qua Yêu cầu đào tạo; rồi lập danh sách (bộ phận), chuẩn bị nội dung (giảng viên), duyệt nội dung (bộ phận, QM), thực hiện, đánh giá (giảng viên, **DCO**), bản giao việc (bộ phận), lưu hồ sơ (QA). | Lưu đồ ghi **DCO** ở bước đánh giá, còn văn bản ghi **QA** ở 5.3.6. Chủ dự án đã nói "QA, ở đây là DCO": cần xác nhận phạm vi (câu D4). |

**Những chỗ SOP chưa rõ** (nên sửa trong lần soát xét SOP, không phải việc của phần mềm): (1) mục 3 giao việc lập danh sách và cấp mã cho QA, còn 5.3.3 và lưu đồ giao cho bộ phận; (2) QA hay DCO nhận danh sách; (3) không có hạn cho việc đánh giá tác động; (4) "cấp tài liệu" 1 đến 4 không được định nghĩa trong SOP này.

## 3. Hệ thống đang làm gì (đã kiểm tra trong code)

- Ô **Requires Training** (và số ngày, lý do bỏ qua) nằm trên **tài liệu** và **revision**. Nó quyết định: revision sau khi duyệt đi vào **Pending Training** hay **Ready for Publishing** (`RevisionService`, 3 chỗ); có được "Complete Training" hay không; có được xuất bản khi chưa có ngày hoàn tất đào tạo (`validatePublishableRevision`); có được giữ chỗ **Training Number** ngay lúc lưu tài liệu; và **chỉ tài liệu có tick mới có dòng ở Document Impact Assessment** (kèm email tôi vừa làm hôm nay).
- Cờ này được đọc ở **26 file backend** (Document, Revision, Training, báo cáo, placeholder xuất bản, ngữ cảnh phân quyền `RevisionWorkflowAuthorizationContext`) và **14 file frontend** (chưa kể test).
- Document Impact Assessment hiện gắn dòng đánh giá vào **Training Activity** (một dòng cho mỗi activity và bộ phận); "bộ phận liên quan" do **bộ phận chủ** chọn lúc đánh giá (`training_impact_departments`).
- Chọn "Không có tác động đào tạo" **chỉ gỡ chặn việc thông báo người học**. Theo code đã đọc (chưa chạy thử), buổi đào tạo vẫn còn và revision vẫn chờ ở Pending Training. Hai nơi quyết định đang mâu thuẫn.
- Người của tài liệu (DCO/tác giả) từng được đề xuất người học lúc soạn; hôm nay đã bỏ (DEC-TRAINING-2026-11-28-03). Màn Training Activity đã có gợi ý "người ma trận yêu cầu".
- **Chưa có** khái niệm Distribution List ở cấp tài liệu. Chữ "distribution" hiện chỉ có ở **Controlled Copies** (phân phối bản sao).

## 4. Thiết kế đề xuất

### 4.1 Vòng đời và các cổng

```
Tạo tài liệu (DCO)           General Information + Distribution List (bộ phận chủ luôn có, khoá)
   │  Save lần sau / tạo revision  ──► email cho trưởng phòng của TỪNG bộ phận trong danh sách
   ▼
Draft → Review → Approval          Các trưởng phòng làm song song:
   │                                 (1) Đánh giá tác động (ký) → có/không cần đào tạo; chọn vị trí; cập nhật ma trận
   │                                 (2) Nếu cần đào tạo: Danh sách người cần học (từ vị trí; sửa được; ký) GỬI CHO DCO
   ▼
CỔNG: Complete Approval            Chỉ qua khi MỌI bộ phận trong danh sách đã đánh giá, và bộ phận nào cần đào tạo
   │                                 đã gửi danh sách người cần học cho DCO
   ├─ không bộ phận nào cần đào tạo ──► Ready for Publishing (không có mã đào tạo)
   └─ có bộ phận cần đào tạo ──► Pending Training
                                    Mở hoạt động đào tạo (cấp mã TRN lúc này), mỗi bộ phận một buổi, người học = danh sách đã gửi
                                    Thông báo người học chỉ sau khi ma trận cập nhật xong (như hiện nay)
                                    Trưởng phòng dạy; ghi kết quả; GỬI danh sách người đã học cho DCO ngay trong ngày học
                                    DCO xác nhận → Complete Training → Ready for Publishing → Effective
```

### 4.2 Hai danh sách khác nhau (cần chủ dự án xác nhận, câu D1)

| | Danh sách người **cần học** (APD.0117 lập trước) | Danh sách người **đã học** (5.3.6) |
|---|---|---|
| Khi nào | Sau đánh giá, **trước Pending Training** | Ngày học, **trong ngày** |
| Ai lập | Trưởng phòng, từ vị trí đã chọn khi đánh giá (người đang giữ các vị trí đó, kể cả người vắng), sửa được kèm lý do | Đơn vị tổ chức (trưởng phòng/giảng viên) |
| Gửi cho | DCO | DCO (và QA cập nhật hồ sơ cá nhân, 5.3.7, 5.3.10) |
| Hệ thống đã có? | **Chưa.** Hôm nay người học được thêm lúc lập buổi đào tạo | **Đã có** (bước "gửi cho QA", cảnh báo hôm nay/trễ) |

### 4.3 Dữ liệu (đề xuất tên, chưa chốt)

- `document_revision_distribution(revision_id, department_id, added_by, added_at, locked)`: danh sách theo **revision**, chép từ revision trước (hoặc từ draft tài liệu lúc tạo revision đầu), DCO sửa được tới Complete Approval. Bộ phận chủ luôn có và khoá.
- Dòng đánh giá gắn vào **(revision, bộ phận)**, không gắn vào Training Activity (câu D5).
- `Requires Training` của revision **không còn do DCO nhập**: là giá trị **suy ra** (có ít nhất một bộ phận kết luận cần đào tạo), hệ thống tự ghi vào cột cũ để báo cáo, placeholder xuất bản và ngữ cảnh phân quyền vẫn đọc được. Số ngày đào tạo lấy từ Training Properties (10 ngày theo 5.1.3).
- Chữ ký mới: "Training List Submitted" (gửi danh sách người cần học). Giữ "Training Impact Assessed".

## 5. Việc phải đổi

### 5.1 Document Control
- Document create/edit, Document detail: **bỏ** tab Training Information; **thêm** tab Distribution List (bảng phân trang phía server, tick, "chọn tất cả", bộ phận chủ khoá). Cảnh báo khi bộ phận không có trưởng.
- Revision (tạo, sửa, review, duyệt, xem): thêm tab Distribution List **chỉ đọc** có trạng thái từng bộ phận (đã đánh giá chưa, kết luận, đã gửi danh sách chưa, trưởng phòng); tab Training Information chỉ hiện khi suy ra cần đào tạo.
- `RevisionService`: cổng ở Complete Approval; quyết định Pending Training hay Ready for Publishing theo giá trị suy ra; `validatePublishableRevision` và Complete Training theo giá trị suy ra; bước nâng version sao chép danh sách.
- `DocumentService`/`DocumentController`/DTO: bỏ `requiresTraining`, `trainingPeriodDays`, `reasonForSkippingTraining` khỏi request tạo (giữ trong response để báo cáo). Legacy Import không đổi (đào tạo trên giấy).
- Stepper (`WorkflowProgressService`), báo cáo, placeholder xuất bản, bộ lọc "Requires Training" của danh sách tài liệu: đọc giá trị suy ra.
- Phân quyền: ai sửa Distribution List (đề xuất: người được sửa draft tài liệu/revision); chính sách vòng đời cho cổng mới; dòng chính sách kiểu V810; **mẫu hợp lệ hoá** theo hồ sơ thay đổi.
- Template (tài liệu mẫu): không có Distribution List, không đào tạo (như hiện nay).

### 5.2 Training Management
- `TrainingDocumentIntegrationService`: không còn tạo activity và số TRN lúc lưu tài liệu; lập dòng đánh giá cho từng bộ phận trong danh sách; tạo activity và cấp mã **khi vào Pending Training** (câu D5); báo/nhắc theo từng bộ phận (đã làm một phần hôm nay: chuyển sang "mỗi bộ phận được tick").
- Document Impact Assessment: dòng theo (revision, bộ phận); hộp thoại đánh giá **bỏ** phần chọn bộ phận liên quan (đã có ở Distribution List); thêm bước **Danh sách người cần học** (tính từ vị trí đã chọn, sửa kèm lý do, **ký và gửi DCO**); kết quả "Không có tác động đào tạo" **chính thức gỡ** yêu cầu đào tạo của bộ phận đó.
- Training Activity mở ở Pending Training: mỗi bộ phận một buổi (đã có cho bản nâng version), người học = danh sách đã gửi; thông báo người học vẫn chờ ma trận cập nhật xong; gửi danh sách người đã học cho DCO trong ngày (đã có, đổi người nhận).
- Màn **theo dõi của DCO**: các tài liệu đang chờ bộ phận nào đánh giá hoặc gửi danh sách (dùng Document Impact Assessment với quyền xem mọi bộ phận, hoặc một tab riêng; câu D7).
- Thông báo: email cho từng trưởng phòng (đã làm), nhắc mạnh khi duyệt xong mà còn bộ phận chưa xong (đã làm), thêm: DCO được báo khi một bộ phận gửi danh sách, và khi có bộ phận trễ.

### 5.3 Dữ liệu cũ
- Tài liệu, revision **đã đóng**: không đổi, cột cũ giữ nguyên (lịch sử).
- Revision **đang chạy** có tick: danh sách = bộ phận chủ; activity đang có giữ nguyên.
- Bảng `training_proposed_participants` (đã bỏ khỏi code hôm nay): quyết định xoá riêng.

## 6. Các câu hỏi cần chủ quy trình quyết

**D1. Có hai danh sách hay một?**
- ☑ ★ Hai danh sách như mục 4.2: người **cần học** gửi DCO trước Pending Training; người **đã học** gửi DCO trong ngày học.
- ☐ Chỉ danh sách người đã học (5.3.6); trưởng phòng không gửi danh sách trước.

**D2. Cổng nào bị chặn cho tới khi các bộ phận xong?**
- ☑ ★ **Complete Approval** (đi sang Pending Training/Ready for Publishing): mọi bộ phận trong danh sách đã đánh giá, và bộ phận cần đào tạo đã gửi danh sách người cần học. Ma trận cập nhật xong vẫn chỉ chặn việc **thông báo người học** (ma trận cần ba người duyệt, chặn cả tài liệu sẽ kẹt lâu).
- ☐ Chặn sớm hơn, ở Submit for Review.
- ☐ Chỉ cảnh báo, không chặn.

**D3. Ai quyết "không cần đào tạo" (cấp 4, chỉnh sửa hình thức)?**
- ☑ ★ **Bộ phận quyết**, bằng đánh giá có ký (kết quả "Không có tác động đào tạo", có lý do). Bộ phận chủ luôn có dòng đánh giá. Không có ô miễn ở cấp tài liệu. Không cần khái niệm "cấp tài liệu".
- ☐ Thêm "cấp tài liệu" (hoặc bảng loại tài liệu mặc định miễn, ví dụ cấp 4): DCO không phải tick, hệ thống bỏ qua đánh giá cho loại đó. Cần bảng ánh xạ và quyết định của QA.
- ☐ Thêm ô DCO "chỉnh sửa hình thức, theo Kiểm soát thay đổi số ..." làm các dòng đánh giá tự điền "không có tác động". Chỉ làm khi có module Kiểm soát thay đổi.

**D4. "QA, ở đây là DCO": phạm vi?**
- ☑ ★ DCO **nhận** cả hai danh sách và **xác nhận hoàn tất** đào tạo tài liệu (thay bước xác nhận của QA, bằng cách cấp quyền `training.activity.close` cho profile DCO); hồ sơ đào tạo cá nhân vẫn do QA giữ (5.3.10).
- ☐ DCO chỉ **nhận**; QA vẫn xác nhận hoàn tất như hiện nay.

**D5. Dòng đánh giá và mã đào tạo gắn vào đâu?**
- ☑ ★ **Theo (revision, bộ phận)**; activity và số TRN chỉ tạo khi có bộ phận cần đào tạo, lúc vào Pending Training (đúng 5.1.4 "trước mỗi hoạt động đào tạo" cấp mã; tài liệu không cần đào tạo không tiêu mã). Việc đổi lớn hơn.
- ☐ Giữ dòng gắn vào activity: tạo activity và số TRN cho mọi tài liệu có danh sách, huỷ khi không ai cần. Đổi ít hơn nhưng để lại số bị huỷ trong sổ FRM.0044.

**D6. Sửa Distribution List sau khi phê duyệt?**
- ☑ ★ Sửa tự do tới Complete Approval; sau đó DCO chỉ **thêm** bộ phận (kèm lý do, vào Audit Trail) cho tới khi người học được thông báo; không bớt bộ phận đã đánh giá.
- ☐ Đóng băng khi duyệt; thêm bộ phận phải làm revision mới.

**D7. DCO theo dõi ở đâu?**
- ☑ ★ Tab Distribution List của revision (trạng thái từng bộ phận) **và** Document Impact Assessment với quyền xem mọi bộ phận.
- ☐ Chỉ tab trên revision.

**D8. Distribution List có dùng luôn cho phân phối bản sao có kiểm soát (Controlled Copies) không?**
- ☑ ★ Chưa. Chỉ dùng cho đào tạo trong đợt này; để dành cho Controlled Copies sau khi chủ dự án quyết.
- ☐ Dùng chung ngay (phạm vi Document Control lớn hơn nhiều).

**D9. Tài liệu có tài liệu liên quan (form dùng chung một mã đào tạo, kiểu "covered")?**
- ☑ ★ Giữ như hiện nay trong đợt này (form liên quan được đào tạo cùng mã của SOP); xem lại trước khi làm, vì mỗi form sẽ có Distribution List riêng.
- ☐ Bỏ cơ chế này.

## 7. Thứ tự làm đề xuất (mỗi đợt chạy được trên DEV)

1. **Quyết định và hồ sơ:** chốt mục 6, ghi Decision Log, mở hai bản ghi thay đổi (Document Control, Training) theo mẫu `08_ONE_CHANGE_RECORD_TEMPLATE.md`; phân tích ảnh hưởng GitNexus cho từng hàm (cờ `requiresTraining` có nhiều người gọi, dự kiến HIGH, sẽ báo trước khi sửa).
2. **Đợt 1, Distribution List và thông báo:** bảng dữ liệu, API, tab Distribution List, chép khi nâng version, email theo từng bộ phận. Chưa chặn, chưa bỏ ô cũ.
3. **Đợt 2, đánh giá theo (revision, bộ phận) và cổng:** chuyển dòng đánh giá, giá trị suy ra, cổng ở Complete Approval, bỏ ô Requires Training, bỏ số ngày theo tài liệu.
4. **Đợt 3, danh sách người cần học và hoạt động đào tạo:** bước gửi danh sách, mở activity ở Pending Training, người nhận là DCO, màn theo dõi.
5. **Kiểm thử:** từng đợt có test đơn vị, âm tính (người sai bộ phận, quyền cũ, chữ ký dùng lại), cạnh tranh (đánh giá muộn trong lúc DCO duyệt; hai trưởng phòng cùng lúc; DCO sửa danh sách khi bộ phận đang đánh giá), thất bại (bộ phận không có trưởng, trưởng nghỉ), chạy kịch bản đầu cuối trên DEV có chụp màn hình; dữ liệu cũ đang chạy.
6. **Tài liệu:** cập nhật SDS Document Control và Training, bảng truy vết, danh sách việc chưa làm.

## 8. Chưa kiểm tra, rủi ro

- Chưa kiểm tra: chính sách phân quyền trong cơ sở dữ liệu có điều kiện dùng thuộc tính `requiresTraining` hay không (mã chỉ đưa thuộc tính này vào ngữ cảnh); phần Document Control ngoài các hàm đã liệt kê; cách các báo cáo, placeholder xuất bản và bộ lọc dùng cờ cũ khi chuyển sang giá trị suy ra; tài liệu liên quan (D9).
- Phần mềm **chưa có "cấp tài liệu"** và chưa có Kiểm soát thay đổi; câu D3 chọn phương án không cần cả hai.
- Rủi ro cao: đổi vòng đời tài liệu (cổng ở Complete Approval) là thay đổi có kiểm soát GMP; dữ liệu đang chạy; cờ cũ được đọc ở nhiều nơi. Đề xuất làm theo ba đợt và không bật cổng cho tới khi đợt 2 qua kiểm thử.
- Email "cần đánh giá tác động" làm hôm nay gửi theo **bộ phận của tài liệu và bộ phận liên quan do bộ phận chủ chọn**; khi Distribution List có, người nhận chuyển thành **mọi bộ phận được DCO tick**.
