"""Step 16: the changes panel of the history opens and closes with the motion of the expanding table rows (height and fade, 0.4 s)."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    b.open(p, f"/documents/online-records/{STATE['recordId']}", 9000)
    p.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)).click(); p.wait_for_timeout(1500)
    p.locator('ol button').filter(has_text='Phiên bản 7').first.click(); p.wait_for_timeout(6000)
    head = p.get_by_role('button', name=re.compile('Thay đổi so với phiên bản')).first
    panel = head.locator('xpath=following-sibling::div').first
    check('open: the changes show', head.get_attribute('aria-expanded') == 'true' and panel.count() == 1)
    heights = []
    head.click()
    for _ in range(8):
        heights.append(panel.bounding_box()['height'] if panel.count() else 0); p.wait_for_timeout(60)
    p.wait_for_timeout(700)
    print('closing heights', [round(h) for h in heights])
    check('closing is animated (several heights in between) and ends gone', len(set(round(h) for h in heights)) >= 3 and panel.count() == 0 and head.get_attribute('aria-expanded') == 'false', heights)
    shot(p, '50-thay-doi-dong')
    head.click(); p.wait_for_timeout(120); mid = head.locator('xpath=following-sibling::div').first
    h1 = mid.bounding_box()['height'] if mid.count() else 0; p.wait_for_timeout(900)
    h2 = head.locator('xpath=following-sibling::div').first.bounding_box()['height']
    print('opening', round(h1), '->', round(h2))
    check('opening is animated too', 0 < h1 < h2, (h1, h2))
    shot(p, '51-thay-doi-mo')
    summary(b)
