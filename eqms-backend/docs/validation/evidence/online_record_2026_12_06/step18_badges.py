"""Step 18: the status badges of the version list have the colours of the shared table."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    b.open(p, f"/documents/online-records/{STATE['recordId']}", 9000)
    p.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)).click(); p.wait_for_timeout(2500)
    def colour(text, cls):
        el = p.locator('ol button span').filter(has_text=re.compile('^' + text + '$')).first
        return cls in (el.get_attribute('class') or '')
    for text, cls in (('Đang cập nhật', 'blue'), ('Đã phê duyệt', 'emerald'), ('Đã được thay thế', 'amber'), ('Đã bỏ', 'red')):
        check(f'{text} is {cls}', colour(text, cls))
    shot(p, '53-badge-mau')
    summary(b)
