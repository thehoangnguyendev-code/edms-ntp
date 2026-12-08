# Update History tab of an Online Record: five layout proposals in one file (?v=a..e). DEV mock data; colours are those of statusColors.ts
import html
CSS = """
*{box-sizing:border-box}body{margin:0;background:#f8fafc;font-family:Inter,system-ui,Segoe UI,sans-serif;color:#0f172a;font-size:14px}
.wrap{max-width:960px;margin:0 auto;padding:16px}.lbl{font-size:12px;color:#64748b;margin:0 0 8px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px}.tabs{display:flex;border-bottom:1px solid #e2e8f0;overflow-x:auto}
.tab{padding:12px 18px;white-space:nowrap;color:#475569;font-weight:500}.tab.on{color:#047857;border-bottom:2px solid #059669}
.pad{padding:16px}.row{display:flex;gap:12px;align-items:center}.col{display:flex;flex-direction:column;gap:12px}
.badge{display:inline-flex;align-items:center;border-radius:999px;border:1px solid;padding:1px 9px;font-size:12px;font-weight:500;white-space:nowrap}
.b-emerald{background:#ecfdf5;color:#047857;border-color:#a7f3d0}.b-blue{background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe}
.b-amber{background:#fffbeb;color:#b45309;border-color:#fde68a}.b-red{background:#fef2f2;color:#b91c1c;border-color:#fecaca}
.muted{color:#64748b}.sm{font-size:12px}.b{font-weight:600}.btn{border:1px solid #059669;color:#047857;background:#fff;border-radius:8px;padding:6px 12px;font-size:13px;font-weight:500;white-space:nowrap}
.btn.on{background:#059669;color:#fff}.sel{border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;background:#fff;display:flex;justify-content:space-between;gap:8px}
.chg{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px}.chg.m{background:#fffbeb;border-color:#fcd34d}.chg.r{background:#fef2f2;border-color:#fca5a5}
.del{text-decoration:line-through;color:#64748b}.new{font-weight:600}.doc{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:18px;position:relative;overflow:hidden}
.doc h4{color:#2b5797;margin:0 0 10px;font-size:15px}.doc table{border-collapse:collapse;width:100%;font-size:12px}.doc td,.doc th{border:1px solid #334155;padding:2px 6px;text-align:left}
.mk-del{color:#b91c1c;text-decoration:line-through;text-decoration-color:#b91c1c}.mk-new{color:#b91c1c;text-decoration:underline}
.wm{position:absolute;right:-20px;top:20px;transform:rotate(-20deg);font-size:34px;font-weight:700;color:#cbd5e1;opacity:.6}
.vi{border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;background:#fff}.vi.on{border-color:#10b981;background:#ecfdf5}
.dots{display:inline-flex;gap:6px;font-size:12px;font-weight:600}.dots .a{color:#047857}.dots .m{color:#b45309}.dots .r{color:#b91c1c}
.tl{position:relative;padding-left:26px}.tl:before{content:"";position:absolute;left:8px;top:6px;bottom:6px;width:2px;background:#e2e8f0}
.tl .dot{position:absolute;left:3px;top:16px;width:12px;height:12px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 2px #cbd5e1;background:#94a3b8}
.tl .dot.e{background:#10b981;box-shadow:0 0 0 2px #a7f3d0}.tl .dot.b{background:#3b82f6;box-shadow:0 0 0 2px #bfdbfe}
table.t{width:100%;border-collapse:collapse}table.t th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#475569;text-align:left;padding:10px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0}
table.t td{padding:10px 12px;border-bottom:1px solid #f1f5f9;white-space:nowrap}.scroll{overflow-x:auto}
.grid2{display:grid;gap:16px;grid-template-columns:260px minmax(0,1fr)}.seg{display:inline-flex;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}
.seg span{padding:6px 12px;font-size:13px;color:#475569;background:#fff}.seg .on{background:#059669;color:#fff}
.drawer{border-left:1px solid #e2e8f0;background:#fff}.note{font-size:12px;color:#475569;border-top:1px dashed #cbd5e1;margin-top:10px;padding-top:8px}
.show-m{display:none;flex-direction:column;gap:8px}.v{display:none}[data-v=a] .va,[data-v=b] .vb,[data-v=c] .vc,[data-v=d] .vd,[data-v=e] .ve{display:block}
@media(max-width:700px){.grid2{grid-template-columns:1fr}.hide-m{display:none!important}.wrap{padding:8px}.pad{padding:12px}.row.wrapm{flex-wrap:wrap}.tab{padding:10px 12px}.two,.stack{grid-template-columns:1fr!important}.show-m{display:flex!important}.sheet{position:relative!important;width:auto!important}}
"""
B = lambda c, t: f'<span class="badge b-{c}">{t}</span>'
V = {8: ('blue', 'Đang cập nhật', '06/12/2026 09:21:25', 'Nguyễn Thế Hoàng', '-', '-', '-', ''),
     7: ('emerald', 'Đã phê duyệt', '06/12/2026 06:37:53', 'Nguyễn Thế Hoàng', 'Approver Test 1', 'Rà soát danh mục', 'Biên bản rà soát RS-2026-12', '1 1 1'),
     6: ('amber', 'Đã được thay thế', '06/12/2026 02:28:10', 'Nguyễn Thế Hoàng', 'Approver Test 1', 'Ghi nhận rà soát định kỳ', 'Biên bản rà soát danh mục', '1 0 0'),
     5: ('amber', 'Đã được thay thế', '06/12/2026 02:24:14', 'Nguyễn Thế Hoàng', 'Approver Test 1', 'Ghi nhận rà soát định kỳ', 'Biên bản rà soát danh mục', '1 0 0'),
     4: ('amber', 'Đã được thay thế', '06/12/2026 02:20:19', 'Nguyễn Thế Hoàng', 'Approver Test 1', 'Bổ sung ghi chú nhà cung cấp', 'Hợp đồng cung cấp BMS', '1 1 0'),
     3: ('amber', 'Đã được thay thế', '06/12/2026 02:13:35', 'Nguyễn Thế Hoàng', 'Approver Test 1', 'Thêm hệ thống BMS', 'Báo cáo thẩm định VR-2026-015', '1 0 0'),
     2: ('red', 'Đã bỏ', '06/12/2026 02:06:34', 'Nguyễn Thế Hoàng', '-', 'Gõ lệch ô', '-', ''),
     1: ('amber', 'Đã được thay thế', '06/12/2026 02:04:49', 'Nguyễn Thế Hoàng', '-', 'Bản tạo từ mẫu', '-', '')}
def dots(s):
    if not s: return '<span class="muted sm">—</span>'
    a, m, r = s.split(); return f'<span class="dots"><span class="a">+{a}</span><span class="m">~{m}</span><span class="r">−{r}</span></span>'
CH = ('<div class="chg m"><div class="row sm">' + B('amber', 'Đã thay đổi') + '<span class="muted">Bảng 2, dòng 2</span></div><div style="margin-top:6px"><span class="muted">Tên hệ thống:</span> <span class="del">EQMS</span> → <span class="new">EQMS (phiên bản 2)</span></div><div class="sm muted" style="margin-top:4px">Lý do: Cập nhật theo biên bản rà soát</div></div>'
      '<div class="chg r"><div class="row sm">' + B('red', 'Đã xoá') + '<span class="muted">Đoạn 2</span></div><div class="del" style="margin-top:6px">Phụ lục thử nghiệm (dữ liệu giả, chỉ dùng trên DEV).</div><div class="sm muted" style="margin-top:4px">Lý do: Câu ghi chú thử không còn cần</div></div>'
      '<div class="chg"><div class="row sm">' + B('emerald', 'Đã thêm') + '<span class="muted">Đoạn 3</span></div><div class="new" style="margin-top:6px">Ghi chú bổ sung: rà soát danh mục hằng năm.</div></div>')
DOC = ('<div class="doc"><div class="wm">FOR PREVIEW</div><h4>DANH MỤC HỆ THỐNG MÁY TÍNH HOÁ CỦA NHÀ MÁY</h4><div class="mk-del sm">Phụ lục thử nghiệm (dữ liệu giả, chỉ dùng trên DEV).</div>'
       '<table style="margin-top:8px"><tr><th>Mã hệ thống</th><th>Tên hệ thống</th><th>Bộ phận</th><th>Phân loại</th></tr><tr><td>CS-001</td><td>EQMS <span class="mk-new">(phiên bản 2)</span></td><td>QA</td><td>4</td></tr><tr><td>CS-002</td><td>Phần mềm máy TOC</td><td>QC</td><td>3</td></tr><tr><td>CS-003</td><td>BMS – Quản lý toà nhà</td><td>Cơ điện</td><td>4</td></tr></table>'
       '<div class="mk-new sm" style="margin-top:8px">Ghi chú bổ sung: rà soát danh mục hằng năm.¶</div></div>')
def vitem(n, on=False):
    c, t, w, who, *_ = V[n]; return f'<div class="vi{" on" if on else ""}"><div class="row" style="justify-content:space-between"><span class="b">Phiên bản {n}</span>{B(c, t)}</div><div class="sm muted">{who}</div><div class="sm muted">{w}</div></div>'
def facts(n):
    c, t, w, who, appr, reason, basis, _ = V[n]
    f = lambda k, v: f'<div><div class="sm muted">{k}</div><div>{v}</div></div>'
    return f'<div class="grid" style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">{f("Cập nhật bởi", who + " · " + w)}{f("Được phê duyệt bởi", appr)}{f("Lý do", reason)}{f("Căn cứ", basis)}</div>'
sel = '<div class="sel"><span>Phiên bản 6 (Đã được thay thế)</span><span>⌄</span></div>'
seg = lambda *items: '<div class="seg">' + ''.join(f'<span class="{"on" if i == 0 else ""}">{x}</span>' for i, x in enumerate(items)) + '</div>'
def shell(label, body):
    return (f'<p class="lbl">{label}</p><div class="card"><div class="tabs"><div class="tab">Thông Tin Chung</div><div class="tab">Nội Dung</div><div class="tab on">Lịch Sử Cập Nhật <span class="badge b-emerald" style="padding:0 6px">8</span></div><div class="tab">Nhật Ký Kiểm Toán</div></div><div class="pad">{body}</div></div>')
# A: master-detail, refined
A = shell('A · Danh sách phiên bản bên trái, chi tiết bên phải (bản đang dùng, gọn lại)',
  '<div class="grid2"><div class="col" style="gap:6px">' + ''.join(vitem(n, n == 7) for n in V) + '</div><div class="col"><div class="card pad">' + facts(7) + '</div>'
  '<div class="row wrapm"><div style="min-width:230px;flex:1">' + sel + '</div>' + seg('Thay đổi (3)', 'File có đánh dấu') + '</div>' + '<div class="col" style="gap:8px">' + CH + '</div></div></div>'
  '<div class="note">Việc chính: chọn một bản, thấy ngay thay đổi so với bản trước. Đổi so với bản cũ: file và danh sách thay đổi là hai chế độ của một khung, không xếp chồng. Đánh đổi: trên điện thoại danh sách bản chiếm một màn trước.</div>')
# B: timeline of expandable cards
tlc = lambda n, ex: (f'<div class="tl" style="margin-bottom:10px"><span class="dot {"b" if n == 8 else "e" if n == 7 else ""}"></span><div class="card pad"><div class="row wrapm" style="justify-content:space-between"><div><span class="b">Phiên bản {n}</span> {B(V[n][0], V[n][1])}</div>'
  f'<div class="row sm muted"><span>{V[n][3]} · {V[n][2]}</span>{dots(V[n][7])}<span>{"⌃" if ex else "⌄"}</span></div></div>' + (f'<div style="margin-top:12px">{facts(n)}<div class="col" style="margin-top:12px;gap:8px">{CH}</div><div class="row" style="margin-top:12px"><button class="btn">Xem file có đánh dấu</button><button class="btn">So sánh với…</button></div></div>' if ex else '') + '</div></div>')
B_ = shell('B · Dòng thời gian: mỗi phiên bản là một thẻ mở rộng, thay đổi nằm ngay trong thẻ',
  tlc(8, False) + tlc(7, True) + tlc(6, False) + tlc(5, False) + '<div class="muted sm" style="padding-left:26px">… 4 phiên bản nữa</div>'
  '<div class="note">Việc chính: đọc lịch sử như nhật ký, ai làm gì, vì sao. Đổi: bỏ cột trái, thay đổi và lý do đi cùng thẻ; file mở ở ngăn trượt. Đánh đổi: so với bản xa hơn cần bấm "So sánh với…".</div>')
# C: compare-first
cstrip = '<div class="row" style="overflow-x:auto;padding-bottom:4px">' + ''.join(f'<div class="vi{" on" if n == 7 else ""}" style="min-width:120px"><div class="b">v{n}</div>{B(V[n][0], V[n][1].replace("Đã được thay thế", "Thay thế"))}</div>' for n in V) + '</div>'
C = shell('C · So sánh là trung tâm: hai ô chọn A ⇄ B, các phiên bản là một dải chip',
  cstrip + '<div class="row wrapm" style="margin:14px 0"><div style="flex:1;min-width:200px"><div class="sm muted">Bản gốc</div>' + sel + '</div><span class="btn">⇄</span><div style="flex:1;min-width:200px"><div class="sm muted">Bản mới</div><div class="sel"><span>Phiên bản 7 (Đã phê duyệt)</span><span>⌄</span></div></div></div>'
  '<div class="row wrapm" style="justify-content:space-between;margin-bottom:12px">' + seg('Thay đổi (3)', 'File có đánh dấu', 'Song song') + dots('1 1 1') + '</div><div class="grid stack" style="display:grid;gap:12px;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)" ><div class="col" style="gap:8px">' + CH + '</div><div class="hide-m">' + DOC + '</div></div>'
  '<div class="note">Việc chính: so hai bản bất kỳ. Đổi: A⇄B rõ ràng, dải chip thay cho danh sách dọc. Đánh đổi: ít chỗ cho lý do và căn cứ của từng bản (nằm trong chip khi bấm).</div>')
# D: table + drawer
rows = ''.join(f'<tr style="{"background:#f8fafc" if n == 7 else ""}"><td class="b" style="color:#059669">v{n}</td><td>{B(V[n][0], V[n][1])}</td><td>{V[n][3]}</td><td>{V[n][2]}</td><td>{V[n][4]}</td><td>{V[n][5]}</td><td>{dots(V[n][7])}</td><td>⋮</td></tr>' for n in (8, 7, 6, 5, 4))
D = shell('D · Bảng như các danh sách khác của hệ thống; bấm một dòng mở ngăn bên phải',
  '<div class="show-m">' + ''.join(f'<div class="vi{" on" if n == 7 else ""}"><div class="row" style="justify-content:space-between"><span class="b">Phiên bản {n}</span>{B(V[n][0], V[n][1])}</div><div class="sm muted">{V[n][3]} · {V[n][2]}</div><div class="row sm" style="justify-content:space-between"><span class="muted">{V[n][5]}</span>{dots(V[n][7])}</div></div>' for n in (8, 7, 6, 5)) + '</div><div class="grid stack" style="display:grid;gap:0;grid-template-columns:minmax(0,1fr) 340px" ><div class="scroll hide-m"><table class="t"><tr><th>Phiên bản</th><th>Trạng thái</th><th>Người cập nhật</th><th>Thời điểm</th><th>Người duyệt</th><th>Lý do</th><th>Thay đổi</th><th>Thao tác</th></tr>' + rows + '</table></div>'
  '<div class="drawer pad col sheet" style="min-width:0"><div class="row" style="justify-content:space-between"><span class="b">Phiên bản 7</span>' + B('emerald', 'Đã phê duyệt') + '</div>' + facts(7) + '<div style="max-width:100%">' + sel + '</div><div class="col" style="gap:8px">' + CH + '</div><button class="btn">Mở file có đánh dấu</button></div></div>'
  '<div class="note">Việc chính: quét nhiều phiên bản một lượt (ai, lúc nào, bao nhiêu thay đổi). Đổi: dùng bảng, cột và menu ⋮ như Hồ sơ Bản quét; chi tiết ở ngăn bên. Đánh đổi: bảng 8 cột kéo ngang ở màn hẹp; trên điện thoại ngăn thành một trang riêng.</div>')
# E: file first with a review pane
E = shell('E · Ngăn xem xét như Word: file chiếm chính, danh sách thay đổi ở bên, bấm để nhảy tới chỗ đó',
  '<div class="row wrapm" style="margin-bottom:12px"><div style="min-width:240px;flex:1"><div class="sm muted">Xem phiên bản</div><div class="sel"><span>Phiên bản 7 · Đã phê duyệt · 06/12 06:37</span><span>⌄</span></div></div><div style="min-width:240px;flex:1"><div class="sm muted">So sánh với</div>' + sel + '</div></div>'
  '<div class="grid two" style="display:grid;gap:12px;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)"><div>' + DOC + '</div><div class="col" style="gap:8px"><div class="row" style="justify-content:space-between"><span class="b">Thay đổi</span>' + dots('1 1 1') + '</div>' + CH + '<div class="sm muted">Cập nhật bởi Nguyễn Thế Hoàng · căn cứ: Biên bản rà soát RS-2026-12</div></div></div>'
  '<div class="note">Việc chính: nhìn thay đổi ngay trong văn bản. Đổi: file là nhân vật chính, ngăn thay đổi đóng vai ngăn Reviewing của Word. Đánh đổi: danh sách phiên bản nằm trong ô chọn, không thấy hết một lượt; ở điện thoại ngăn thay đổi xếp dưới file.</div>')
HEADER = '<div class="lbl" style="font-size:13px"><b>Lịch Sử Cập Nhật · hồ sơ APD.2375-R01</b> · dữ liệu mẫu từ DEV · nội dung rộng 960px (màn 1280 trừ sidebar)</div>'
for v, body in (('a', A), ('b', B_), ('c', C), ('d', D), ('e', E)):
    open(f'{v}.html', 'w', encoding='utf-8').write(f'<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lịch sử {v.upper()}</title><style>{CSS}</style></head><body data-v="{v}"><div class="wrap">{HEADER}{body}</div></body></html>')
print('ok')
