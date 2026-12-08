exec(open('build.py',encoding='utf-8').read().split("body = ''.join")[0])
radio = lambda on, t, s: f'<div style="display:flex;gap:8px;padding:8px 10px;border:1px solid {"#059669" if on else "#e2e8f0"};border-radius:8px;margin-bottom:6px;{"background:#ecfdf5" if on else ""}"><span>{"◉" if on else "○"}</span><div><b>{t}</b><div class="muted">{s}</div></div></div>'
a = ('<div class="guide">Khi <b>tạo tài liệu</b> — thêm đúng một ô "Cách sử dụng"</div>' + top('Tạo tài liệu mới', '<button class="btn">Huỷ</button><button class="btn">Lưu</button>') +
 '<div class="card" style="display:grid;grid-template-columns:1fr 1fr;gap:20px"><div><label>Tên tài liệu</label><div class="in">Danh mục hệ thống máy tính hoá</div><label>Loại tài liệu</label><div class="in">APD – Phụ lục</div><label>Bộ phận</label><div class="in">QA</div></div><div><label>Cách sử dụng *</label>' +
 radio(False,'Chỉ đọc','Như tài liệu thường') + radio(True,'Cập nhật trực tiếp trên phần mềm','Sau khi Hiệu lực, người được giao mở bằng OnlyOffice để cập nhật') +
 '<label>Ai được cập nhật *</label><div class="in">Nguyễn Văn A (QA)</div><label>Ai phê duyệt mỗi lần cập nhật *</label><div class="in">Trưởng phòng QA</div></div></div>')
b = ('<div class="guide">Khi <b>cần dùng</b> — vào menu <b>Hồ sơ cập nhật trực tuyến</b>, không phải đi tìm file</div>' +
 '<div style="display:grid;grid-template-columns:230px 1fr;gap:14px"><div class="card"><b>Kiểm soát Tài liệu</b><p>Tất cả tài liệu</p><p>Bản sao có kiểm soát</p><p style="background:#d1fae5;color:#065f46;padding:6px 8px;border-radius:8px;font-weight:700">Hồ sơ cập nhật trực tuyến</p></div>'
 '<div>' + top('Hồ sơ cập nhật trực tuyến', '') + '<div class="card"><div class="in muted" style="margin-bottom:10px">Tìm theo mã hoặc tên...</div><table><tr><th>Tài liệu gốc</th><th>Tên</th><th>Phiên bản hồ sơ</th><th>Cập nhật gần nhất</th><th>Trạng thái</th><th></th></tr>'
 '<tr><td>APD.0000</td><td>Danh mục hệ thống máy tính hoá</td><td>2</td><td>06/12/2026</td><td><span class="chip">Hiệu lực</span></td><td><button class="btn go">Mở</button></td></tr>'
 '<tr><td>APD.0001</td><td>Danh mục thiết bị phòng QC</td><td>5</td><td>01/12/2026</td><td><span class="chip w">Chờ phê duyệt</span></td><td><button class="btn">Mở</button></td></tr></table></div>'
 '<p class="muted">Cũng mở được từ trang chi tiết của tài liệu APD.0000, bằng nút "Mở hồ sơ".</p></div></div>')
for name, html in (('tao-tai-lieu', a), ('noi-lay-ho-so', b)):
    open(name + '.html','w',encoding='utf-8').write(HEAD + f'<section class="step on">{html}</section>')
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); p = br.new_page(viewport={'width':1140,'height':520})
    for name in ('tao-tai-lieu','noi-lay-ho-so'):
        p.goto('file:///' + os.path.abspath(name + '.html').replace(os.sep,'/')); p.screenshot(path=name + '.png', full_page=True); os.remove(name + '.html')
    br.close()
