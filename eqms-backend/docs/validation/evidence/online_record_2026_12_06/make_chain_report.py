import fitz, os, re, sys
sys.stdout.reconfigure(encoding='utf-8')
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'chain', 'screens')
CAP = {
'01': 'Bước 1 - Tài liệu: chọn cách sử dụng "Một hồ sơ duy nhất", người cập nhật và người phê duyệt',
'02': 'Bước 2 - Tài liệu APD.2377 (file APD.0021.02) đã Hiệu lực',
'03': 'Bước 3 - DCO thấy nút Tạo Hồ sơ trên tài liệu Hiệu lực',
'04': 'Bước 4 - Hồ sơ vừa tạo, chưa có chuỗi chữ ký: DCO thấy nút Thiết lập Chữ ký',
'05': 'Bước 5 - Trình soạn thảo mở bản sao của file để đặt ô ký (nút Chèn Ô ký ở góc trên phải)',
'06': 'Bước 6 - Bấm vào ô cần ký rồi bấm Chèn Ô ký: ô thứ nhất',
'07': 'Bước 7 - Bốn ô ký {{SIGN:1}}..{{SIGN:4}} đã được chèn vào bốn ô của bảng chữ ký',
'08': 'Bước 8 - Tab Chữ ký: hệ thống đọc file và tự hiện bốn ô',
'09': 'Bước 9 - DCO chọn thứ tự ký và người ký cho từng ô (không có ý nghĩa chữ ký riêng)',
'10': 'Bước 10 - Đã lưu chữ ký; nút Kích hoạt Chuỗi Chữ ký sáng lên',
'11': 'Bước 11 - Sau khi ký kích hoạt: chuỗi chạy, file có ô ký là bản đã duyệt',
'12': 'Bước 12 - Người cập nhật (IT staff) mở hồ sơ',
'13': 'Bước 13 - Trình soạn thảo của người cập nhật (không có nút Chèn Ô ký)',
'14': 'Bước 14 - Người cập nhật nhập hệ thống EQMS vào bảng',
'15': 'Bước 15 - Gửi Phê duyệt: nhập căn cứ',
'16': 'Bước 16 - Ký ô thứ nhất rồi gửi: chuyển sang người ký thứ hai',
'17': 'Bước 17 - Người ký thứ hai xem toàn bộ file và có nút Ký / Trả lại',
'18': 'Bước 18 - Tab Chữ ký sau khi ký lần hai: người thứ ba đang chờ',
'19': 'Bước 19 - Người ký thứ ba thấy các chữ ký trước và danh sách thay đổi (không tính chữ ký là thay đổi)',
'20': 'Bước 20 - Người thứ ba trả lại: bản cập nhật quay về người sửa, chữ ký của lượt này bị xoá',
'21': 'Bước 21 - Người cập nhật thấy lý do trả lại và gửi lại',
'22': 'Bước 22 - Đã đủ bốn chữ ký; bản cập nhật được phê duyệt; hiện nút Xuất PDF',
'23': 'Bước 23 - File Word có bốn chữ ký nằm đúng bốn ô, viết theo mẫu của E-Sign Configuration (không còn dòng [SIGN])',
'24': 'Bước 24 - Xuất PDF chỉ hiện khi tất cả đã ký (cho người soạn / DCO)',
'25': 'Bước 25 - PDF xuất ra: chữ ký theo mẫu chung nằm trong các ô',
'26': 'Bước 26 - Bản cập nhật mới: chữ ký cũ trở lại thành ô ký {{SIGN:n}}',
'27': 'Bước 27 - Xoá nhầm ô ký thứ tư',
'28': 'Bước 28 - Thêm hệ thống thứ hai',
'29': 'Bước 29 - DCO thay người ký trước lượt của họ',
'30': 'Bước 30 - Chọn người thay thế',
'31': 'Bước 31 - Đã thay người ký',
'32': 'Bước 32 - Lịch sử cập nhật và so sánh hai bản',
'33': 'Bước 33 - Nhật ký Kiểm toán',
'34': 'Bước 34 - Bản cập nhật thứ ba: ô ký trở lại',
'35': 'Bước 35 - Bảng ký trước khi xoá ô',
'36': 'Bước 36 - Ô ký thứ tư đã bị xoá: không gửi được',
'37': 'Bước 37 - Thông tin chung có mục Chuỗi Chữ ký',
'38': 'Bước 38 - Danh sách hồ sơ',
'39': 'Bước 39 - Điện thoại: tab Chữ ký',
}
files = sorted(f for f in os.listdir(D) if f.endswith('.png'))
doc = fitz.open()
W, H = 842, 595
for f in files:
    key = f[:2]
    page = doc.new_page(width=W, height=H)
    page.insert_text((28, 30), CAP.get(key, f), fontsize=13, fontname='helv') if False else None
    # Vietnamese: draw the caption with a font that has the glyphs
    page.insert_textbox(fitz.Rect(24, 12, W - 24, 44), CAP.get(key, f), fontsize=12, fontfile=r'C:\Windows\Fonts\arial.ttf', fontname='arial')
    img = fitz.Pixmap(os.path.join(D, f))
    r = fitz.Rect(24, 50, W - 24, H - 20)
    scale = min(r.width / img.width, r.height / img.height)
    w, h = img.width * scale, img.height * scale
    page.insert_image(fitz.Rect(r.x0 + (r.width - w) / 2, r.y0, r.x0 + (r.width + w) / 2, r.y0 + h), stream=img.tobytes('jpeg', jpg_quality=82))
out = os.path.join(os.path.dirname(D), 'BAO_CAO_ANH_CHUOI_CHU_KY.pdf')
doc.save(out, garbage=4, deflate=True); print(out, len(doc), os.path.getsize(out))
