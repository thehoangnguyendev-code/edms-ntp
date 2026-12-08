"""Chain step 6: an update in which a signature box was deleted cannot be submitted; the work is then discarded."""
from chain_common import *
RID = S['recordId']
api = lib31.U('user.a.test')
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    with p.context.expect_page() as popup:
        (button(p, 'Tiếp tục Cập nhật') if button(p, 'Tiếp tục Cập nhật').count() else button(p, 'Mở để Cập nhật')).click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    d = api.call('GET', f'/online-records/{RID}'); w = d['workingVersion']
    snap(e, '34-ban-cap-nhat-thu-ba-o-ky-tro-lai')
    check('the stamps are boxes again in the new update', w['signatures'] == [] and w['status'] == 'EDITING', w)
    e.mouse.click(700, 500); e.keyboard.press('Control+Home'); e.wait_for_timeout(1000)
    e.mouse.move(800, 600)
    for _ in range(6): e.mouse.wheel(0, 100); e.wait_for_timeout(200)
    e.wait_for_timeout(1500); snap(e, '35-tabl-ky-truoc-khi-xoa')
    # delete the fourth box by hand (the cell is at the right end of the approval table)
    e.mouse.click(1185, 675); e.wait_for_timeout(500); e.keyboard.press('End'); e.keyboard.press('Shift+Home'); e.keyboard.press('Delete'); e.wait_for_timeout(5000)
    snap(e, '36-o-ky-thu-tu-da-bi-xoa')
    code, dd, t = attempt(api, 'POST', f"/online-records/versions/{w['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api), 'changeReasons': {}})
    check('submitting without a signature box is refused with its own reason', code == 409 and 'ONLINE_RECORD_SIGNATURE_BOX_MISSING' in t, f'{code} {t[:160]}')
    # the work is given up: discarded with a reason; the approved version is untouched
    b.open(p, f'/documents/online-records/{RID}', 9000)
    button(p, 'Bỏ Bản đang sửa').click(); p.wait_for_timeout(1000)
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Xoá nhầm ô ký, bỏ bản đang sửa'); p.wait_for_timeout(400)
    dlg.get_by_role('button', name=re.compile(r'^(Bỏ|Huỷ bỏ|Loại bỏ|Discard)$', re.I)).last.click(); p.wait_for_timeout(5000)
    d = api.call('GET', f'/online-records/{RID}')
    check('discarded; the approved version still has its four signatures', d['workingVersion'] is None and d['currentVersion']['status'] == 'APPROVED' and len(d['currentVersion']['signatures']) == 4, d['currentVersion']['signatures'])
    summary(b)
