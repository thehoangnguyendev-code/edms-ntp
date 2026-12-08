"""Final run, part c: user.a.test starts an update and types a row; hands it over to DCO Test 1, who completes and submits it (and signs box 1); the three others sign in order; the last signature approves."""
import os
from chain_common import *
RID = S['recordId']
api = {u: lib31.U(u) for u in ('user.a.test', 'dco.test1', 'approver.test1', 'user.c.test', 'admin')}
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def open_editor(p, label):
    with p.context.expect_page() as popup:
        button(p, label).click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    return e
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    if not api['user.a.test'].call('GET', f'/online-records/{RID}')['workingVersion']:
        e = open_editor(p, 'Mở để Cập nhật')
        e.mouse.click(361, 758); e.wait_for_timeout(800)
        row = ('1', 'EQMS', 'EQMS-001', 'Server + 3 PC', 'Phòng IT', 'Quản lý hệ thống chất lượng', 'EQMS v1.0', '1.0.0', 'GAMP 4', 'Đã thẩm định')
        for i, value in enumerate(row):
            e.keyboard.type(value, delay=40)
            if i < len(row) - 1: e.keyboard.press('Tab')
            e.wait_for_timeout(250)
        e.wait_for_timeout(5000); shot(e, 'k07-nguoi-cap-nhat-thu-nhat-da-dien-mot-dong')
    else:
        e = None
    (p.bring_to_front() if e else None); p.wait_for_timeout(800); b.open(p, f'/documents/online-records/{RID}', 6000)
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    check('the holder may hand it over', d['capabilities']['handOver'] is True and d['capabilities']['submit'] is True, d['capabilities'])
    button(p, 'Chuyển cho Người khác').click(); p.wait_for_timeout(1200)
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('textbox').last.fill('Tôi điền xong phần đầu, nhờ DCO Test 1 kiểm tra, hoàn thiện và gửi'); p.wait_for_timeout(500)
    shot(p, 'k08-chuyen-ban-dang-cap-nhat-cho-nguoi-khac')
    dlg.get_by_role('button', name=re.compile('^Chuyển cho Người khác$', re.I)).click(); p.wait_for_timeout(9000)
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    check('now held by DCO Test 1; the first person can no longer edit or submit it (he manages records, so he may still hand it over)', d['workingVersion']['editedByName'] == 'DCO Test 1' and not d['capabilities']['edit'] and not d['capabilities']['submit'], (d['workingVersion']['editedByName'], d['capabilities']))
    shot(p, 'k09-ban-dang-cap-nhat-da-chuyen')
    if e: e.close()

    q = b.login('dco.test1')
    b.open(q, f'/documents/online-records/{RID}', 9000)
    check('DCO Test 1 may edit and submit', api['dco.test1'].call('GET', f'/online-records/{RID}')['capabilities']['submit'] is True)
    e2 = open_editor(q, 'Tiếp tục Cập nhật')
    shot(e2, 'k10-nguoi-thu-hai-thay-dong-da-dien-va-hoan-thien')
    button(e2, 'Gửi Phê duyệt').click(); e2.wait_for_timeout(1000)
    dlg = e2.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Báo cáo thẩm định EQMS số VR-2026-020'); e2.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); e2.wait_for_timeout(1500)
    sign(e2, 'dco.test1', 'Người hoàn thiện ký ô 1'); e2.wait_for_timeout(25000)
    d = api['dco.test1'].call('GET', f'/online-records/{RID}')
    w = d['workingVersion']
    check('submitted by the second person, who signed box 1; the first signer of the chain is not the one who started', w['status'] == 'PENDING_APPROVAL' and [s['userName'] for s in w['signatures']] == ['DCO Test 1'], w['signatures'])
    e2.close()
    for user, label in (('approver.test1', 'Người ký thứ hai'), ('user.c.test', 'Người ký thứ ba'), ('admin', 'Người ký thứ tư')):
        r = b.login(user); b.open(r, f'/documents/online-records/{RID}', 9000); r.wait_for_timeout(5000)
        if user == 'approver.test1': shot(r, 'k11-nguoi-ky-thu-hai-thay-ban-de-nghi')
        button(r, 'Ký').click(); r.wait_for_timeout(1200)
        sign(r, user, label); r.wait_for_timeout(9000)
        d = api[user].call('GET', f'/online-records/{RID}')
        print(user, [s['stepNo'] for s in (d['workingVersion'] or d['currentVersion'])['signatures']], d['chain']['nextStepNo'])
    d = api['admin'].call('GET', f'/online-records/{RID}')
    check('the last signature approved the update: version 2 is the approved one, nothing is waiting', d['workingVersion'] is None and d['currentVersion']['versionNo'] == 2 and len(d['currentVersion']['signatures']) == 4, (d['currentVersion']['versionNo'], len(d['currentVersion']['signatures'])))
    r.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); r.wait_for_timeout(2500); shot(r, 'k12-bon-chu-ky-da-ky-het')
    r.get_by_role('tab', name=re.compile('Nhật ký kiểm toán', re.I)).click(); r.wait_for_timeout(3500); shot(r, 'k13-nhat-ky-kiem-toan-co-buoc-chuyen')
    acts = [x[0] for x in sql(f"select distinct action_type from audit_logs where entity_id='{RID}'")]
    check('the Audit Trail has the hand-over', 'ONLINE_RECORD_HANDED_OVER' in acts, acts)
    summary(b)
