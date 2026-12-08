"""The changes of an update waiting for a signature are in a drawer: the person who signs next opens the Content tab and the Changes button."""
import os
from chain_common import *
RID = S['recordId']
a = lib31.U('user.a.test')
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    with p.context.expect_page() as popup:
        button(p, 'Mở để Cập nhật').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    e.mouse.click(361, 790); e.wait_for_timeout(800)
    row = ('2', 'Hệ thống TOC', 'TOC-001', 'Server + 1 PC', 'Phòng QC', 'Phân tích TOC', 'TOC v3.2', '3.2.0', 'GAMP 3', 'Đã thẩm định')
    for i, value in enumerate(row):
        e.keyboard.type(value, delay=40)
        if i < len(row) - 1: e.keyboard.press('Tab')
        e.wait_for_timeout(250)
    e.wait_for_timeout(5000)
    button(e, 'Gửi Phê duyệt').click(); e.wait_for_timeout(1000)
    dlg = e.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').first.fill('Báo cáo thẩm định TOC số VR-2026-031'); e.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); e.wait_for_timeout(1500)
    sign(e, 'user.a.test', 'Người cập nhật ký ô 1'); e.wait_for_timeout(25000)
    d = a.call('GET', f'/online-records/{RID}')
    check('submitted: waiting for the second signature', d['workingVersion'] and d['workingVersion']['status'] == 'PENDING_APPROVAL', (d['workingVersion'] or {}).get('status'))
    e.close()
    q = b.login('approver.test1'); b.open(q, f'/documents/online-records/{RID}', 9000); q.wait_for_timeout(4000)
    q.get_by_role('tab', name=re.compile('Nội dung', re.I)).click(); q.wait_for_timeout(3000)
    check('the Content tab has the Changes button and no longer lists the changes in the page', button(q, 'Thay đổi').count() >= 1 and q.get_by_text('Thêm 1, sửa 0, xoá 0').count() == 0)
    shot(q, 'n01-tab-noi-dung-gon-hon-nut-thay-doi')
    button(q, 'Thay đổi').last.click(); q.wait_for_timeout(1500)
    check('the drawer shows who submitted, the reason, the basis and the changes', q.get_by_text('Báo cáo thẩm định TOC số VR-2026-031').count() >= 1 and q.get_by_text('Đã thêm').count() >= 1)
    shot(q, 'n02-ngan-keo-thay-doi')
    summary(b)
