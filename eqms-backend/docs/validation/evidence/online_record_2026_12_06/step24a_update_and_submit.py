"""Chain step 3a: the updater (user.a.test) opens the record, adds a system to the list in the editor, submits and signs the first box."""
from chain_common import *
api = lib31.U('user.a.test')
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f"/documents/online-records/{S['recordId']}", 9000)
    d = api.call('GET', f"/online-records/{S['recordId']}")
    check('the updater may open it; the signatures cannot be set up again', d['capabilities']['openForUpdate'] is True and d['capabilities']['setUpSignatures'] is False and d['capabilities']['sign'] is False, d['capabilities'])
    snap(p, '12-nguoi-cap-nhat-mo-ho-so')
    with p.context.expect_page() as popup:
        button(p, 'Mở để Cập nhật').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    snap(e, '13-trinh-soan-thao-nguoi-cap-nhat')
    check('the editor of an update has no Insert Signature Box button', button(e, 'Chèn Ô ký').count() == 0)
    e.mouse.click(361, 758); e.wait_for_timeout(800)
    row = ('1', 'EQMS', 'EQMS-001', 'Server + 3 PC', 'Phòng IT', 'Quản lý hệ thống chất lượng', 'EQMS v1.0', '1.0.0', 'GAMP 4', 'Đã thẩm định')
    for i, value in enumerate(row):
        e.keyboard.type(value, delay=40)
        if i < len(row) - 1: e.keyboard.press('Tab')
        e.wait_for_timeout(250)
    e.wait_for_timeout(5000); snap(e, '14-da-nhap-mot-he-thong')
    button(e, 'Gửi Phê duyệt').click(); e.wait_for_timeout(1000)
    dlg = e.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Báo cáo thẩm định EQMS số VR-2026-020'); e.wait_for_timeout(500); snap(e, '15-nhap-can-cu-gui')
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); e.wait_for_timeout(1500)
    sign(e, 'user.a.test', 'Người cập nhật ký ô 1'); e.wait_for_timeout(25000); snap(e, '16-da-gui-ky-o-dau')
    d = api.call('GET', f"/online-records/{S['recordId']}")
    w = d['workingVersion']
    print({k: w.get(k) for k in ('status', 'versionNo')}, w['signatures'], d['chain']['nextStepNo'])
    check('submitted: waiting for the second signature; the first box is signed by the updater', w['status'] == 'PENDING_APPROVAL' and [s['stepNo'] for s in w['signatures']] == [1] and d['chain']['nextStepNo'] == 2, w['signatures'])
    keep(workingVersionId=w['id'])
    # nobody else may jump the order; the one who updated cannot sign again
    for who in ('approver.test1', 'admin', 'user.a.test'):
        code, dd, t = attempt(lib31.U(who), 'POST', f"/online-records/versions/{w['id']}/sign", {'reason': 'x', 'signatureToken': lib31.sign(lib31.U(who))})
        check(f'{who} cannot sign out of turn', code in (403, 409), f'{code} {t[:120]}')
    summary(b)
