# Đề xuất: nhân sự cấp cao không thuộc bộ phận trong Tuân thủ đào tạo (12/12/2026)

Trạng thái: **chủ hệ thống chọn B (12/12/2026), đã làm và kiểm trên DEV (V996), chưa commit.** Ghi nhận: DEC-TRAINING-2026-12-12-01. Hai điểm còn lại đã quyết (DEC-TRAINING-2026-12-12-02): APD.0024 vẫn áp dụng cho cấp cao, ghi theo Position (chức danh), người giao không ép trong phần mềm (phương án C); tình trạng đào tạo của cấp cao chỉ hiện cho người có quyền riêng training.senior_status.view (phương án B, V998).

## SOP.0003.02 nói gì (đã đọc toàn văn)
- Mục 2: áp dụng cho "tất cả nhân sự trong các phòng ban của nhà máy". SOP không nói đến người không thuộc phòng ban nào.
- Mục 3: có dòng riêng cho QM và PM (đào tạo định kỳ hằng năm, tài liệu ban hành mới), tức hai chức danh này phải được đào tạo.
- Mục 5.3.1: ma trận của vị trí quản lý cấp cao (Quản lý chất lượng, Quản lý sản xuất) do **bộ phận QA lập**. Chú thích APD.0011: vị trí quản lý có thể ghi là "các cấp quản lý".
- Mục 5.3.4: danh sách tham gia phải gồm mọi nhân viên trong phạm vi đào tạo, kể cả người đang vắng.
- Mục 5.3.10: **QA** quản lý hồ sơ đào tạo cá nhân của từng nhân viên (APD.0014), lưu ít nhất 10 năm.
- Mục 5.3.8: **trưởng đơn vị** lập bản giao việc (APD.0024). SOP không nói ai giao việc cho giám đốc.
- Mục 5.3.11: chuyển vị trí được viết theo bộ phận tiếp nhận.

## Phần mềm hiện làm gì với người không thuộc bộ phận (kiểm trong code)
- View `training_effective_requirements`: dòng của ma trận cấp cao mang `department_id` rỗng; các dòng chung toàn nhà máy chỉ được nhân cho từng bộ phận trong danh mục. Người không thuộc bộ phận không nhận dòng nào qua view này.
- Tuân thủ, Hoàn thành ma trận, Đánh giá tác động tài liệu, Yêu cầu đào tạo hằng năm, Rà soát nhân sự đều lọc `department_id = ?`: người đó không xuất hiện.
- Danh sách người dự buổi đào tạo vẫn tìm được người đó qua ô đã tick cho chức vụ, nhưng không qua dòng "mọi nhân viên".
- Phân công công việc: theo vị trí làm việc trong bộ phận, không áp dụng.

## Hướng giải quyết
**A. Nhóm riêng "Quản lý cấp cao"** (không phải bộ phận trong danh mục). Thêm một lựa chọn nhóm vào mọi nơi hỏi "bộ phận"; yêu cầu = dòng toàn nhà máy + dòng ma trận cấp cao; người = người giữ chức vụ cấp cao. Sạch về ý nghĩa, nhưng chạm khoảng 8 dịch vụ và các màn chọn bộ phận.

**B. QA là bộ phận quản lý đào tạo của nhân sự cấp cao không có bộ phận** (khuyên chọn). Căn cứ 5.3.1 và 5.3.10. Một thiết lập trong Training Properties "Bộ phận quản lý đào tạo của nhân sự cấp cao" (mặc định Quality Assurance): ma trận và dòng ẩn của người đó mang bộ phận này, còn tài khoản vẫn để trống bộ phận. Các truy vấn hiện có chạy được vì người đó nằm trong tập người của QA. Cần thêm: dòng "chung của bộ phận" của QA không áp cho người có tài khoản trống bộ phận (chỉ áp dòng toàn nhà máy và dòng đã tick cho chức vụ); kiểm lại Tuân thủ, Hoàn thành ma trận, tác động tài liệu.
  Đánh đổi: trưởng bộ phận QA và người có quyền xem bộ phận QA sẽ thấy tình trạng đào tạo của giám đốc. Theo SOP, QA vốn giữ hồ sơ này.

**C. Theo đơn vị kinh doanh (Production Unit).** Cần thêm tầng đơn vị cho ma trận và Tuân thủ; SOP không có khái niệm này. Không khuyên.

## Cần chủ hệ thống quyết (SOP không trả lời)
1. Chọn A hay B.
2. Giám đốc/Quản lý cấp cao có cần bản giao việc (APD.0024) không; nếu có thì ai ký.
3. Trưởng bộ phận QA có được thấy tình trạng đào tạo của giám đốc không (nếu chọn B).
