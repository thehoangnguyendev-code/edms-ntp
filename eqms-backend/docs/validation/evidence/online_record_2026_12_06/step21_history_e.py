"""Step 21: the history tab as the reviewing pane (E), wide and narrow."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    for name, size in (('wide', {'width': 1600, 'height': 1000}), ('phone', {'width': 390, 'height': 900})):
        p.set_viewport_size(size)
        p.goto(B + f"/documents/online-records/{STATE['recordId']}", wait_until='domcontentloaded'); p.wait_for_timeout(9000)
        t = p.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)); t.scroll_into_view_if_needed(); t.click(force=True); p.wait_for_timeout(1500)
        picker = p.get_by_label('Phiên bản cần xem') if p.get_by_label('Phiên bản cần xem').count() else None
        # the choice of version: the second newest approved one
        p.wait_for_timeout(22000)
        over = p.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(f'{name}: no horizontal scroll', over <= 0, over)
        check(f'{name}: the pane of changes is there', p.get_by_text(re.compile(r'^Thêm \d+, sửa \d+, xoá \d+$')).count() >= 1 or p.get_by_text('Không thấy thay đổi', exact=False).count() >= 1)
        shot(p, f'56-lich-su-ngan-xem-xet-{name}')
    summary(b)
