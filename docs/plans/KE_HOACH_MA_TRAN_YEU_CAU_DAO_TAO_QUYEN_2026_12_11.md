# Ma trận và yêu cầu đào tạo: 3 trạng thái, chỉ người lập được sửa, ma trận cấp cao riêng

Quyết định của chủ hệ thống ngày 11/12/2026.

## Quyết định
1. Trạng thái: **Draft → Pending Review → Effective**; ma trận thêm **Obsoleted**. Bỏ bước rà soát riêng và trạng thái Pending Approval / Approved.
2. Ai làm được gì là do quyền được gắn, không gắn cứng theo chức danh.
3. Chỉ **người lập** được sửa và nộp bản của mình. Khi người đó nghỉ hoặc đổi việc: người có quyền quản trị đào tạo chuyển người lập, bắt buộc ghi lý do.
4. Quản lý chất lượng và Quản lý sản xuất: **mỗi vị trí một ma trận riêng**; ma trận phòng ban không còn hai cột này.
5. Ma trận phòng QA làm như mọi phòng.

## Phần A. Vòng đời (V987)
- DB: ràng buộc trạng thái và trigger khoá bản đã hiệu lực; chỉ mục "một bản đang mở" gồm DRAFT, PENDING_REVIEW.
- Dữ liệu cũ: đang chờ rà soát → trả về Draft (huỷ việc rà soát); đang chờ duyệt → Pending Review; Approved → Effective.
- Workflow Authorization: bỏ luật REVIEW; APPROVE, REJECT chuyển sang từ Pending Review. Sửa Action Matrix.
- Quyền `training.requirement.review` và permission set của nó: xoá. Lịch sử chữ ký rà soát giữ nguyên.
- Server: nộp = chọn thẳng người duyệt. Bỏ API review. Màn hình: nhãn trạng thái, hộp chọn người duyệt.

## Phần B. Chỉ người lập được sửa
- Người lập = `prepared_by`. Sửa, nộp: phải là người lập và còn quyền soạn đúng phạm vi.
- Chuyển người lập: quyền `training.admin.manage`, người nhận phải có quyền soạn, ghi lý do, ghi Audit Trail (cũ → mới), báo người nhận.
- Ai từng là người lập của bản đó không được duyệt bản đó.

## Phần C. Ma trận vị trí cấp cao
- `training_matrices`: thêm phạm vi POSITION (một ma trận cho một vị trí cấp cao).
- Quyền mới `training.matrix.manage_senior` (lập ma trận cấp cao, không phụ thuộc phòng ban).
- Mọi chỗ đọc ma trận phòng ban (giao việc, tuân thủ, tác động đào tạo, nhắc việc, hiệu lực) đọc thêm ma trận vị trí.

## Cần QA quyết (không chặn việc làm)
- APD.0118 còn ô ký "Trưởng phòng QA rà soát": sẽ để trống khi in.
- SOP.0003 cần ghi đúng số bước phê duyệt.

## Kiểm tra
Test viết trước cho từng phần, chạy trên database tạm; triển khai DEV; thử luồng thật trên bản copy và chụp màn hình.
