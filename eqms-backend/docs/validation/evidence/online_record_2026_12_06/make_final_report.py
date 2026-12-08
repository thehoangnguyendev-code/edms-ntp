import fitz, os, sys
sys.stdout.reconfigure(encoding='utf-8')
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'chain', 'screens')
FONT = r'C:\Windows\Fonts\arial.ttf'
STEPS = [
 ('h01-tai-lieu-co-nut-tao-ho-so', 'Bước 1 - Tài liệu Hiệu lực có nút Tạo Hồ sơ (người có quyền manage, loại tài liệu cho phép)'),
 ('k01-tai-lieu-hieu-luc-co-nut-tao-ho-so', 'Bước 2 - Tài liệu APD (file APD.0021.02) đã Hiệu lực; DCO thấy nút Tạo Hồ sơ'),
 ('k02-tao-ho-so-hai-nguoi-cap-nhat', 'Bước 3 - Tạo hồ sơ: tên (để trống thì dùng tên tài liệu), hai người cập nhật, "Chỉ được thêm"'),
 ('k03-ho-so-chua-co-chuoi-chu-ky', 'Bước 4 - Hồ sơ mới: chưa có chuỗi chữ ký nên chưa mở để cập nhật được; DCO thấy Thiết lập Chữ ký'),
 ('k04-bon-o-ky-da-chen-trong-trinh-soan-thao', 'Bước 5 - Trong trình soạn thảo, DCO bấm vào từng ô cần ký rồi bấm Chèn Ô ký (bốn ô)'),
 ('k05-chon-nguoi-ky-nguoi-ky-khac-nguoi-cap-nhat', 'Bước 6 - Chọn thứ tự và người ký từng ô; người ký khác người cập nhật'),
 ('k06-chuoi-chu-ky-da-kich-hoat', 'Bước 7 - Chuỗi chữ ký đã kích hoạt (ký điện tử); các nút chân trang không còn'),
 ('k07-nguoi-cap-nhat-thu-nhat-da-dien-mot-dong', 'Bước 8 - Người cập nhật thứ nhất mở hồ sơ và điền một dòng'),
 ('k08-chuyen-ban-dang-cap-nhat-cho-nguoi-khac', 'Bước 9 - Chuyển bản đang cập nhật cho người cập nhật khác: chỉ cần chọn người và nhập lý do'),
 ('k09-ban-dang-cap-nhat-da-chuyen', 'Bước 10 - Đã chuyển: bản dở giờ thuộc DCO Test 1'),
 ('k10-nguoi-thu-hai-thay-dong-da-dien-va-hoan-thien', 'Bước 11 - Người thứ hai mở thấy dòng đã điền, hoàn thiện rồi gửi phê duyệt và ký ô thứ nhất'),
 ('k11-nguoi-ky-thu-hai-thay-ban-de-nghi', 'Bước 12 - Người ký thứ hai xem toàn bộ file và có nút Ký / Trả lại'),
 ('k12-bon-chu-ky-da-ky-het', 'Bước 13 - Bốn chữ ký đã đủ; chữ ký cuối cùng phê duyệt bản cập nhật'),
 ('k13-nhat-ky-kiem-toan-co-buoc-chuyen', 'Bước 14 - Nhật ký kiểm toán có bước chuyển người cập nhật'),
 ('k14-xuat-pdf-khi-da-ky-het', 'Bước 15 - Xuất PDF chỉ hiện khi tất cả đã ký (cho người cập nhật / DCO)'),
 ('k15-pdf-trang-1', 'Bước 16 - PDF xuất ra: trang 1'),
 ('k15-pdf-trang-2', 'Bước 17 - PDF xuất ra: chữ ký theo mẫu chung nằm trong các ô, không có chữ [SIGN]'),
 ('h04-canh-bao-da-co-ho-so', 'Bước 18 - Tài liệu đã có hồ sơ: hỏi lại trước khi tạo thêm'),
 ('h05-tao-ho-so-thu-hai', 'Bước 19 - Hồ sơ thứ hai (ví dụ thiết bị thứ hai): bắt buộc nhập tên'),
 ('g01-thong-tin-chung-co-lien-ket-thay', 'Bước 20 - Hồ sơ: liên kết Thay Người Cập Nhật (khi người điền nghỉ việc)'),
 ('g02-chon-nguoi-moi', 'Bước 21 - Chọn người mới thay người cập nhật (có lý do và chữ ký điện tử)'),
 ('g03-da-thay', 'Bước 22 - Đã thay người cập nhật; tài liệu không phải làm lại'),
 ('h07-ho-so-da-dung-su-dung', 'Bước 23 - Khi tài liệu có revision mới Hiệu lực: hồ sơ cũ bị dừng sử dụng, vẫn xem được lịch sử'),
 ('h08-danh-sach-ho-so-cu-va-moi', 'Bước 24 - Danh sách hồ sơ: hồ sơ cũ "Không còn sử dụng"; tạo hồ sơ mới từ revision mới'),
]
SUMMARY = [
 'BÁO CÁO KIỂM THỬ - HỒ SƠ TRỰC TUYẾN TẠO TỪNG HỒ SƠ TỪ TÀI LIỆU HIỆU LỰC (DEV, 06/12/2026)',
 '',
 'Phạm vi: tạo hồ sơ từ tài liệu Hiệu lực; thiết lập chuỗi chữ ký trong file Word; chuyển bản đang cập nhật giữa hai người cập nhật;',
 'ký lần lượt, chữ ký cuối phê duyệt; xuất PDF; thay người cập nhật; hồ sơ bị dừng khi có revision mới.',
 '',
 'Kết quả chạy trên DEV (tài liệu APD.2386 - file APD.0021.02):',
 ' - Tạo hồ sơ: đạt (6/6 kiểm tra). Hai người cập nhật; không có người duyệt ở cấp tài liệu.',
 ' - Hồ sơ chưa có chuỗi chữ ký không mở cập nhật được: đạt.',
 ' - Chuyển bản đang cập nhật cho người khác, ký, phê duyệt: đạt (6/6 kiểm tra; 1 kiểm tra viết sai kỳ vọng số phiên bản, đã xác nhận phiên bản 3 là đúng).',
 ' - Xuất PDF khi đã ký hết: đạt (4/4). Người ký không phải người cập nhật/DCO bị từ chối.',
 ' - Hồ sơ thứ hai có cảnh báo; thay người cập nhật; hồ sơ bị dừng bởi revision mới thật: đạt (các lần chạy trước, ảnh bước 18-24).',
 ' - Unit test: OnlineRecordServiceRulesTest 22 bài đạt.',
 '',
 'Chưa kiểm / còn mở:',
 ' - Ô chọn "Cho phép hồ sơ trực tuyến" ở màn Document Type mới qua typecheck, chưa xem trên trình duyệt.',
 ' - Hồ sơ APD.2375/2377/2378 cũ sau migration V937.',
 ' - Thông báo cho người cập nhật mới chỉ gửi qua sự kiện sẵn có (chưa dịch tiếng Việt); hồ sơ Excel; chưa commit.',
]
doc = fitz.open(); W, H = 842, 595
p = doc.new_page(width=W, height=H); y = 40
for i, line in enumerate(SUMMARY):
    p.insert_text((36, y), line, fontsize=14 if i == 0 else 11, fontfile=FONT, fontname='arial'); y += 26 if i == 0 else 20
for stem, cap in STEPS:
    f = os.path.join(D, stem + '.png')
    if not os.path.exists(f): print('missing', stem); continue
    page = doc.new_page(width=W, height=H)
    page.insert_textbox(fitz.Rect(24, 12, W - 24, 44), cap, fontsize=12, fontfile=FONT, fontname='arial')
    img = fitz.Pixmap(f); r = fitz.Rect(24, 50, W - 24, H - 20)
    s = min(r.width / img.width, r.height / img.height); w, h = img.width * s, img.height * s
    page.insert_image(fitz.Rect(r.x0 + (r.width - w) / 2, r.y0, r.x0 + (r.width + w) / 2, r.y0 + h), stream=img.tobytes('jpeg', jpg_quality=82))
out = os.path.join(os.path.dirname(D), 'BAO_CAO_KIEM_THU_TAO_HO_SO_TUNG_CAI.pdf')
doc.save(out, garbage=4, deflate=True); print(out, len(doc), os.path.getsize(out))
