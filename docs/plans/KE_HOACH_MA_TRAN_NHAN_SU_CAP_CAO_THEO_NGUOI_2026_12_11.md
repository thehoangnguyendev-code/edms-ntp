# Ma trận đào tạo của nhân sự cấp cao: theo Chức vụ và người giữ (11/12/2026)

Chủ hệ thống đã chọn: **1A kết hợp 1B** và **2A**. Thay cho phần "vị trí công việc cấp cao" làm trong V989.

## Quy tắc
1. Danh mục **Chức vụ** có ô "Quản lý cấp cao" (ví dụ Quality Manager, Production Manager).
2. Tạo ma trận: chọn một người đang giữ chức vụ cấp cao; hệ thống hiện Chức vụ.
3. Một ma trận cho một cặp (Chức vụ, người). Người khác lên thay thì lập ma trận mới, điền sẵn nội dung của người trước.
4. Khi ma trận mới hiệu lực, ma trận của người trước cho cùng Chức vụ chuyển Đã lỗi thời.
5. Người không còn giữ chức vụ thì không gửi, không duyệt được ma trận của họ.
6. Bên trong là danh sách nội dung (Nội dung, Loại, Hình thức, Hằng năm), không có cột Vị trí công việc.
7. Quyền lập (`training.matrix.manage` + `training.matrix.manage_senior`) và quyền duyệt không đổi.

## Cách làm
- Mỗi cặp (Chức vụ, người) là một dòng ẩn trong `training_job_roles` (`hr_position_id`, `holder_user_id`), người giữ được ghi vào `training_person_positions` khi ma trận hiệu lực. Nhờ đó phần tính người phải học, Tuân thủ và Hồ sơ đào tạo giữ nguyên.
- Dòng ẩn không xuất hiện ở màn Vị trí Công việc và Bản giao việc.
- V991: cột mới ở `positions`, `training_job_roles`, `training_matrix_rows.training_method`; ngưng các vị trí công việc cấp cao cũ chưa có ma trận.
- Đổi tên một chức vụ cấp cao thì Chức vụ trên hồ sơ người giữ đổi theo.

## Còn mở (cần QA quyết)
- Người giữ chức vụ nghỉ hoặc đổi chức vụ mà chưa có người thay: yêu cầu đào tạo của ma trận cũ vẫn còn cho tới khi ma trận mới hiệu lực.
- Người cấp cao không có bộ phận được quản lý dưới bộ phận QA (DEC-TRAINING-2026-12-12-01, V996). Còn mở: danh sách lọc theo tên bộ phận tài khoản (rà soát, sự kiện, hồ sơ, mẫu chữ ký) chưa hiện giám đốc cho người chỉ xem bộ phận QA; giám đốc sau này có bộ phận thì vai trò ẩn vẫn ở bộ phận cũ.
- Quyền xem đào tạo của quản lý cấp cao (V998, DEC-TRAINING-2026-12-12-02): màn Tuân thủ, Hoàn thành ma trận, Rà soát nhân sự ẩn họ với người không có quyền. Còn mở: chưa có chỗ đính kèm bản APD.0024 đã ký (cho mọi nhân viên); báo cáo Tuân thủ đào tạo và danh sách chọn người dự vẫn gồm họ.
