# Bản mẫu minh hoạ (không nối phần mềm): cập nhật một APD danh mục bằng OnlyOffice có kiểm soát.
HEAD = '''<!doctype html><meta charset="utf-8"><title>Bản mẫu: cập nhật APD</title><style>
*{box-sizing:border-box;font-family:Segoe UI,Arial,sans-serif}body{margin:0;background:#f8fafc;color:#0f172a;font-size:14px}
.step{display:none;max-width:1100px;margin:0 auto;padding:18px}.step.on{display:block}
.guide{background:#0f172a;color:#fff;border-radius:10px;padding:12px 16px;margin-bottom:16px;font-size:15px}.guide b{color:#6ee7b7}
h1{font-size:22px;margin:0}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;gap:8px}
.btn{border:1px solid #059669;color:#047857;background:#fff;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}.btn.go{background:#059669;color:#fff;box-shadow:0 0 0 4px #a7f3d0}.btn.off{border-color:#cbd5e1;color:#94a3b8}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:14px}
.tabs{display:flex;gap:22px;border-bottom:1px solid #e2e8f0;margin:-4px 0 14px}.tabs span{padding:6px 0 10px;color:#475569;font-weight:600}.tabs span.on{color:#047857;border-bottom:2px solid #059669}
table{border-collapse:collapse;width:100%;background:#fff}th,td{border:1px solid #cbd5e1;padding:7px 10px;text-align:left}th{background:#f1f5f9;font-size:12px}
.new{background:#fef9c3}.chip{display:inline-block;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:600;background:#d1fae5;color:#065f46}.chip.w{background:#fef3c7;color:#92400e}
.bar{background:#334155;color:#fff;padding:8px 12px;border-radius:10px 10px 0 0;display:flex;justify-content:space-between;align-items:center}.ribbon{background:#e2e8f0;padding:6px 12px;font-size:12px;color:#475569}
.page{background:#fff;border:1px solid #cbd5e1;padding:26px}.modal{max-width:520px;margin:30px auto;box-shadow:0 20px 50px #0003}
label{display:block;font-weight:600;margin:10px 0 4px}.in{border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;width:100%;background:#fff}
.muted{color:#64748b;font-size:12px}
</style>'''
def row(c, name, dep, gamp, date, cls=''): return f'<tr class="{cls}"><td>{c}</td><td>{name}</td><td>{dep}</td><td>{gamp}</td><td>{date}</td></tr>'
def table(extra=False, mark=True):
    r = row('CS-001','EQMS','QA','4','12/11/2026') + row('CS-002','Phần mềm máy TOC','QC','3','02/03/2026')
    if extra: r += row('CS-003','BMS','Cơ điện','4','05/12/2026','new' if mark else '')
    return f'<table><tr><th>Mã hệ thống</th><th>Tên hệ thống</th><th>Bộ phận</th><th>Phân loại GAMP</th><th>Ngày thẩm định</th></tr>{r}</table>'
def doc(extra, mark): return f'<div class="page"><p style="text-align:center;font-weight:700">APD.0000 – DANH MỤC HỆ THỐNG MÁY TÍNH HOÁ</p>{table(extra, mark)}</div>'
def top(title, buttons): return f'<div class="top"><h1>{title}</h1><div style="display:flex;gap:8px">{buttons}</div></div>'
def tabs(active): return '<div class="tabs">' + ''.join(f'<span class="{"on" if t==active else ""}">{t}</span>' for t in ['Nội dung','Lịch sử cập nhật','Nhật ký Kiểm toán']) + '</div>'
def nxt(n, text, cls='go'): return f'<button class="btn {cls}" onclick="show({n})">{text}</button>'
steps = [
 ('Người phụ trách mở danh mục. Màn hình chỉ <b>xem</b>, không sửa được. Vừa thẩm định xong BMS nên bấm <b>Mở để cập nhật</b>.',
  top('Danh mục Hệ thống Máy tính hoá', nxt(1,'Mở để cập nhật') + '<button class="btn">Xuất PDF</button>') +
  '<div class="card">' + tabs('Nội dung') + '<p><span class="chip">Phiên bản 1 · Đã duyệt</span> <span class="muted">Cập nhật 12/11/2026</span></p>' + doc(False, False) + '</div>'),
 ('OnlyOffice mở ra trong phần mềm, trên một <b>bản làm việc</b> (bản đã duyệt không đổi). Gõ thêm dòng như làm trên Word. Xong bấm <b>Lưu và gửi duyệt</b>.',
  '<div class="bar"><span>Đang cập nhật: bản làm việc của phiên bản 2 · người khác không mở sửa được</span><span>' + nxt(2,'Lưu và gửi duyệt') + '</span></div><div class="ribbon">Tệp · Trang chủ · Chèn · Bố cục &nbsp;|&nbsp; Theo dõi thay đổi: BẬT</div>' + doc(True, True) +
  '<p class="muted">Dòng tô vàng là dòng vừa gõ thêm.</p>'),
 ('Phần mềm hỏi <b>vì sao sửa</b> và <b>căn cứ</b> là gì, rồi ký điện tử.',
  '<div class="card modal"><h1 style="font-size:18px">Gửi duyệt cập nhật</h1><label>Lý do cập nhật *</label><div class="in">Thêm hệ thống BMS sau khi thẩm định</div><label>Căn cứ *</label><div class="in">Báo cáo thẩm định BMS (chọn tài liệu)</div><label>Người phê duyệt *</label><div class="in">Trưởng phòng QA</div><label>Mật khẩu ký *</label><div class="in">••••••••</div><p style="text-align:right">' + nxt(0,'Huỷ','') + ' ' + nxt(3,'Ký và gửi') + '</p></div>'),
 ('QA nhận thông báo, mở ra thấy <b>hai bản đặt cạnh nhau</b> để biết đã đổi gì, rồi <b>Ký phê duyệt</b> hoặc Trả lại.',
  top('Phê duyệt cập nhật danh mục', '<button class="btn">Trả lại</button>' + nxt(4,'Ký phê duyệt')) +
  '<div class="card"><b>Lý do:</b> Thêm hệ thống BMS sau khi thẩm định &nbsp; <b>Căn cứ:</b> Báo cáo thẩm định BMS</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><p><b>Đang hiệu lực (v1)</b></p>' + doc(False, False) + '</div><div><p><b>Đề nghị (v2)</b></p>' + doc(True, True) + '</div></div>'),
 ('Xong. Danh mục hiện <b>phiên bản 2</b> và bị khoá. Tab <b>Lịch sử cập nhật</b> giữ mọi lần sửa; bản cũ vẫn mở xem được.',
  top('Danh mục Hệ thống Máy tính hoá', nxt(0,'Xem lại từ đầu','') + '<button class="btn">Xuất PDF</button>') +
  '<div class="card">' + tabs('Lịch sử cập nhật') + '<table><tr><th>Phiên bản</th><th>Người cập nhật</th><th>Người duyệt</th><th>Ngày duyệt</th><th>Lý do</th><th></th></tr><tr><td><span class="chip">2 · Hiệu lực</span></td><td>Nguyễn Văn A</td><td>Trưởng phòng QA</td><td>06/12/2026</td><td>Thêm hệ thống BMS</td><td>Xem</td></tr><tr><td>1</td><td>Nguyễn Văn A</td><td>Trưởng phòng QA</td><td>12/11/2026</td><td>Lập danh mục</td><td>Xem</td></tr></table></div><div class="card">' + doc(True, False) + '</div>'),
]
body = ''.join(f'<section class="step{" on" if i==0 else ""}" id="s{i}"><div class="guide">Bước {i+1}/5 — {g}</div>{h}</section>' for i,(g,h) in enumerate(steps))
open('ban_mau_cap_nhat_apd.html','w',encoding='utf-8').write(HEAD + body + '<script>function show(n){document.querySelectorAll(".step").forEach((s,i)=>s.classList.toggle("on",i==n));scrollTo(0,0)}</script>')
