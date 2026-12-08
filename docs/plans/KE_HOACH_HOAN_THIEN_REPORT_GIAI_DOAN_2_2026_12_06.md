# Module Report: phiếu chọn giải pháp hoàn thiện, giai đoạn 2 (2026-12-06)

Trạng thái: **ĐỀ XUẤT, chưa code.** Căn cứ: đọc mã nguồn, đối chiếu bảng dữ liệu trên DEV (chỉ đọc), chạy kiểm thử Report (front-end 165/165; backend không dùng DB 113/113). Chưa chạy báo cáo thật trên DEV, chưa mở màn hình. Không phải phê duyệt GMP.

Cách dùng: đánh dấu `[x]` vào một ô cho mỗi mục. Ô đầu tiên của mỗi mục là đề xuất của trợ lý. Muốn nhanh: trả lời "theo đề xuất" hoặc "theo đề xuất, trừ B3 và C2". Mục nào bạn không chọn thì tôi không làm.

Mỗi loại báo cáo mới là một thay đổi có kiểm soát: một bản ghi thay đổi, phân tích tác động GitNexus trước khi sửa, kiểm thử phạm vi quyền, kiểm thử âm tính, quét UUID trong file xuất, rồi chạy thật qua màn hình trên DEV. Chỉ làm trên DEV, không commit nếu bạn chưa yêu cầu.

---

## A. Quyền, cấu hình và dọn dẹp (nên làm trước)

### A1. Quyền duyệt mẫu báo cáo
Hiện còn hai quyền: `reports.definition.approve` và `reports.definition.approve_gmp`. Không bộ quyền nào có `approve_gmp`, nên mẫu GMP mới không ai duyệt được. Quyết định 2026-11-15 của bạn là chỉ còn một quyền duyệt.
- [ ] **a. Gộp thành một quyền `reports.definition.approve`** (xoá `approve_gmp`, không giữ tên cũ), giữ người duyệt khác tác giả và chữ ký điện tử. Tôi cập nhật mọi nơi dùng và chuyển các bộ quyền đang giữ quyền cũ.
- [ ] b. Giữ hai quyền, chỉ cấp `approve_gmp` cho một bộ quyền QA.
- [ ] c. Không đổi.

Bộ quyền nhận quyền duyệt (chỉ cần chọn nếu chọn a hoặc b): [ ] QA Lead / [ ] khác: ______

### A2. Quyền quản lý lưu trữ báo cáo
`reports.retention.manage` chưa có bộ quyền nào giữ, nên không ai đổi được chính sách lưu trữ hay quản lý lưu trữ file báo cáo.
- [ ] **a. Cấp cho bộ quyền quản trị báo cáo / QA** (đề xuất: bộ quyền đang giữ quyền duyệt ở A1), kèm kiểm thử.
- [ ] b. Không cấp, ghi chú là chưa dùng.

### A3. Tem "TEST" và watermark "FOR PREVIEW ONLY"
Giao diện báo cáo mặc định trên DEV đang có tem TEST và watermark FOR PREVIEW ONLY, nên mọi PDF mang chúng.
- [ ] **a. Gỡ khỏi giao diện mặc định**, để người dùng chọn tem và watermark khi cần.
- [ ] b. Giữ trên DEV, nhưng đảm bảo bản cài PROD không có (kiểm khi cài).

### A4. Dữ liệu thử trên DEV
Hơn 40 mẫu thử (RPT.0009 đến RPT.0039...), 4 lịch thử, nhiều lần chạy thử.
- [ ] **a. Giữ nguyên** (mẫu đã Effective không xoá được; lịch sử chạy là bằng chứng kiểm thử). Chỉ đánh dấu rõ là mẫu thử.
- [ ] b. Xoá mẫu Draft và lịch thử, giữ phần còn lại.

---

## B. Nguồn dữ liệu mới theo module

Quy tắc chung cho mọi loại mới: phạm vi quyền (cá nhân, bộ phận, đơn vị, hệ thống) như module gốc, không mở rộng quyền xem; tên người luôn là tên, không bao giờ là UUID; trường nhạy cảm dán nhãn Sensitive; mỗi loại tối đa 30 cột.

### B1. Backup & Restore (dữ liệu thật của module mới)
Hiện báo cáo Backup and Restore Activity chỉ đọc Audit Trail. Dữ liệu thật nằm ở `backup_reports` (báo cáo sao lưu máy chủ gửi về) và `restore_records` (hồ sơ khôi phục).
- [ ] **a. Hai loại mới:** *Backup Reports* (số báo cáo, loại DB/Files/Copy to NAS2/Restore, trạng thái, bắt đầu, kết thúc, thời lượng, dung lượng, số tệp, nơi lưu, máy chủ, dung lượng NAS còn trống) và *Restore Records* (số hồ sơ, loại diễn tập/thật, kết quả, thời điểm thực hiện, trạng thái duyệt, người ghi, người duyệt, ngày duyệt, số tệp thiếu/được chấp nhận/khác biệt). Quyền xem `backup.module.view`, phạm vi hệ thống. Không bao giờ là cột: khoá báo cáo, địa chỉ cho phép gửi, đường dẫn NAS đầy đủ. Giữ báo cáo Audit Trail hiện có và sửa lại mô tả cho đúng.
- [ ] b. Một loại gộp "Backup and Restore Evidence" (hai nguồn trong một, tách bằng cột Kind).
- [ ] c. Không làm, chỉ giữ báo cáo Audit Trail của module.

### B2. Document Control
Chọn các loại muốn làm (có thể chọn nhiều):
- [ ] **a. Revision Workflow Steps**: mỗi dòng một bước của revision (tài liệu, revision, hành động, từ/đến trạng thái, người thực hiện, thời điểm, lý do trả lại, số lần bị trả lại). Dùng cho thời gian xử lý và thanh tra. Nguồn: 9.667 dòng lịch sử.
- [ ] **b. Periodic Reviews**: lịch sử rà soát định kỳ (tài liệu, ngày rà soát, kết quả, người rà soát, ngày rà soát kế tiếp, có chữ ký). Hiện báo cáo chỉ có "ngày rà soát kế tiếp".
- [ ] **c. Online Records**: bản ghi trực tuyến và phiên bản (số bản ghi, tài liệu, phiên bản, trạng thái, người sửa, người duyệt, thời điểm, lý do). Không có cột đường dẫn lưu trữ, mã băm hay khoá sửa.
- [ ] **d. Executed Records (Scanned Records)**: hồ sơ đã điền (số hồ sơ, biểu mẫu, cách nhận, trạng thái, người điền, người duyệt, bị từ chối vì sao).
- [ ] **e. Controlled Copy Recalls**: thu hồi bản sao kiểm soát (đợt thu hồi, bản sao, kết quả đối chiếu, quá hạn thu hồi).
- [ ] f. Không làm nhóm này.

### B3. Training Management
- [ ] **a. Training Test Results**: kết quả bài kiểm tra (người, hoạt động, lần thi, điểm, phần trăm, đạt/không đạt, thời điểm). Dữ liệu cá nhân: phạm vi theo người/bộ phận như Training Records.
- [ ] **b. Work Suspensions**: đình chỉ làm việc do chưa đạt đào tạo (người, hoạt động, chủ đề, ngày đình chỉ, ngày gỡ, cơ sở gỡ). Nguồn: 127 dòng.
- [ ] **c. Training Requirements**: yêu cầu đào tạo (số yêu cầu, năm, loại, bộ phận, trạng thái, hạn, người soạn/duyệt/phê duyệt).
- [ ] **d. Impact Assessments**: đánh giá tác động (hoạt động, kết quả, bộ phận, vị trí, người đánh giá, ngày). Nguồn: 241 dòng.
- [ ] **e. Personnel Reviews**: rà soát nhân sự khi đổi bộ phận, nghỉ dài hạn (loại, người, ngày sự kiện, trạng thái, ngày đóng).
- [ ] f. Không làm nhóm này.

### B4. Security & Authorization
- [ ] **a. SoD Violations**: kết quả quét vi phạm phân tách nhiệm vụ (ngày quét, người quét, số vi phạm, chi tiết từng vi phạm: người, hai quyền xung đột).
- [ ] **b. Time-Limited Grants**: quyền có thời hạn (người, bắt đầu, kết thúc, trạng thái, lý do, người cấp, người huỷ).
- [ ] **c. Active Sessions**: phiên đăng nhập (người, thiết bị, lần hoạt động cuối, trạng thái). Địa chỉ IP và user agent là cột **Sensitive**, chỉ người có quyền xem Audit Trail.
- [ ] d. Permission Sets & Profiles: danh sách bộ quyền, hồ sơ quyền và số người giữ (không có nội dung quyền chi tiết nếu bạn không muốn).
- [ ] e. Không làm nhóm này.

### B5. Các nguồn còn lại
- [ ] a. User Notifications (thông báo trong ứng dụng của người dùng).
- [ ] b. Knowledge Activity (lượt xem, phản hồi, đăng ký theo dõi).
- [ ] c. Master Data lists: đơn vị, bộ phận, chức danh, nơi lưu trữ, chính sách lưu trữ.
- [ ] **d. Chưa làm, đợi có nhu cầu thật** (đề xuất: các nguồn này ít khi cần cho thanh tra).

---

## C. Nền tảng báo cáo

### C1. Ngôn ngữ của file báo cáo
Hiện tiêu đề cột và chữ cố định trong file chỉ có tiếng Anh, dù giao diện có tiếng Việt. Dữ liệu người dùng nhập (tên tài liệu, tên bộ phận...) luôn giữ nguyên như đã lưu, theo quyết định "không dịch dữ liệu".
- [ ] **a. Chọn khi chạy (và khi lập lịch), mặc định theo ngôn ngữ của người chạy.** Dịch tiêu đề cột, tên trạng thái, chữ cố định của bìa, chân trang, lưu ý GMP; dữ liệu giữ nguyên. Mỗi file ghi rõ ngôn ngữ đã dùng.
- [ ] b. Chỉ tiếng Anh, giữ như hiện nay.
- [ ] c. Chỉ tiếng Việt cho cả hệ thống.

### C2. Báo cáo theo từng bản ghi (hồ sơ tổng hợp)
Hiện chỉ có báo cáo dạng danh sách (dòng và biểu đồ).
- [ ] **a. Chưa làm.** Dùng danh sách có lọc theo một tài liệu hoặc một nhân viên là đủ cho giai đoạn này.
- [ ] b. Làm một hồ sơ tổng hợp tài liệu (Document Dossier): một tài liệu với mọi revision, người rà soát/duyệt, bản sao kiểm soát, đào tạo và Audit Trail, xuất PDF cho thanh tra.
- [ ] c. Làm cả hồ sơ tổng hợp tài liệu và hồ sơ đào tạo của một nhân viên.

### C3. Ai được thêm loại báo cáo
Hiện thêm loại mới phải có lập trình viên viết nguồn; màn hình Report Types chỉ bật/tắt.
- [ ] **a. Giữ như vậy** (an toàn, mọi nguồn đều qua kiểm soát thay đổi). Thêm một **kiểm thử hợp đồng** áp cho mọi nguồn: có quyền yêu cầu, có phạm vi, không UUID, trường nhạy cảm đã dán nhãn, giới hạn cột. Nguồn mới chỉ qua khi đạt.
- [ ] b. Cho quản trị tự ghép loại mới từ các nguồn có sẵn (rủi ro quyền và dữ liệu cao, tốn công lớn).

### C4. Báo cáo ghép dữ liệu nhiều module
- [ ] **a. Chưa làm.**
- [ ] b. Làm vài loại ghép cố định có nhu cầu rõ (ví dụ "Tài liệu và tình trạng đào tạo": tài liệu, yêu cầu đào tạo, số người đã/chưa đào tạo).

### C5. CSV
CSV hiện không có biểu đồ và không có lưu ý GMP (để máy đọc).
- [ ] **a. Giữ như vậy**, ghi rõ trong tài liệu hướng dẫn.
- [ ] b. Thêm dòng ghi chú đầu file CSV (có thể làm hỏng việc nhập vào công cụ khác).

---

## D. Chứng minh loại báo cáo đã có (không phải lựa chọn: tôi sẽ làm khi bắt đầu)

Bảy loại chưa có mẫu nào trên DEV: Training Matrix, Training Job Roles, Training Job Assignments, Permission Holders, Report Runs, Notification Delivery, System Announcements. Tôi sẽ tạo mẫu thử cho từng loại và chạy thật PDF, XLSX, CSV bằng tài khoản có và không có quyền, ghi kết quả vào bản ghi thay đổi.
- [ ] **Làm** (đề xuất)
- [ ] Không làm

---

## E. Thứ tự đề xuất

1. **Đợt 1:** A1 đến A4 và B1 (đang thiếu và rủi ro cao nhất; B1 vì dữ liệu mới của module sao lưu chưa báo cáo được).
2. **Đợt 2:** phần đã chọn ở B2 và B3 (đề xuất B2a, B2b, B3a, B3b trước).
3. **Đợt 3:** B4, C1 (ngôn ngữ), D.
4. **Sau:** B5, C2 đến C4 khi có nhu cầu thật.

Thứ tự tôi sẽ làm: [ ] theo đề xuất / [ ] khác: ______

## F. Chưa nằm trong kế hoạch này

QA xác nhận câu chữ lưu ý GMP trên file báo cáo; chuẩn bị PROD (dịch vụ vẽ biểu đồ và khoá của nó); commit; viết SQL tự do; công thức người dùng tự nhập.
