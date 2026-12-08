"""Chain step 5: a second update. The stamps are boxes again; deleting a box is refused at submission; the DCO replaces the QA Manager before that person signs; history keeps the old signer."""
from chain_common import *
RID = S['recordId']
api = {u: lib31.U(u) for u in ('user.a.test', 'dco.test1', 'approver.test1', 'admin', 'user.c.test')}


def api_sign(user, reason):
    return attempt(api[user], 'POST', f"/online-records/versions/{S['v2']}/sign", {'reason': reason, 'signatureToken': lib31.sign(api[user])})


with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    with p.context.expect_page() as popup:
        button(p, 'Mở để Cập nhật').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    snap(e, '26-ban-cap-nhat-moi-o-ky-tro-lai-thanh-o-trong')
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    w = d['workingVersion']; S['v2'] = w['id']; keep(v2=w['id'])
    check('the new update starts without signatures', w['status'] == 'EDITING' and w['signatures'] == [], w)
    ch = api['user.a.test'].call('GET', f"/online-records/versions/{w['id']}/changes")
    check('the stamps of the last signatures are boxes again: nothing differs from the approved version', ch['unchanged'] is True and ch['changes'] == [], ch)

    # delete the fourth box: the update cannot be submitted
    e.mouse.click(1185, 895); e.wait_for_timeout(500); e.keyboard.press('End'); e.keyboard.press('Shift+Home'); e.keyboard.press('Delete'); e.wait_for_timeout(4000)
    snap(e, '27-da-xoa-o-ky-thu-tu')
    code, dd, t = attempt(api['user.a.test'], 'POST', f"/online-records/versions/{w['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api['user.a.test']), 'changeReasons': {}})
    check('submitting without a signature box is refused', code == 409 and 'ONLINE_RECORD_SIGNATURE_BOX_MISSING' in t or 'ONLINE_RECORD_NOTHING_CHANGED' in t, f'{code} {t[:160]}')
    e.keyboard.type('{{SIGN:4}}', delay=40); e.wait_for_timeout(1000)
    # a second system in a new row
    e.mouse.click(1266, 758); e.wait_for_timeout(500); e.keyboard.press('End'); e.keyboard.press('Tab'); e.wait_for_timeout(500)
    row = ('2', 'BMS', 'BMS-001', 'Server + PLC', 'Cơ điện', 'Giám sát toà nhà', 'BMS v2', '2.1.0', 'GAMP 4', 'Đã thẩm định')
    for i, value in enumerate(row):
        e.keyboard.type(value, delay=40)
        if i < len(row) - 1: e.keyboard.press('Tab')
        e.wait_for_timeout(250)
    e.wait_for_timeout(5000); snap(e, '28-them-he-thong-thu-hai')
    button(e, 'Gửi Phê duyệt').click(); e.wait_for_timeout(1000)
    dlg = e.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Báo cáo thẩm định BMS số VR-2026-031'); e.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); e.wait_for_timeout(1500)
    sign(e, 'user.a.test', 'Người cập nhật ký ô 1 (bản 5)'); e.wait_for_timeout(25000)
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    check('submitted: the box was put back, so the update goes to the second signer', d['workingVersion']['status'] == 'PENDING_APPROVAL' and d['chain']['nextStepNo'] == 2, d['workingVersion'])
    code, dd, t = api_sign('dco.test1', 'Người ký thứ hai (bản 5)')
    check('the second signer signs', code == 200, f'{code} {t[:150]}')

    # the DCO replaces the QA Manager before that person signs
    q = b.login('dco.test1'); b.open(q, f'/documents/online-records/{RID}', 9000)
    q.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); q.wait_for_timeout(3000); snap(q, '29-dco-thay-nguoi-ky-truoc-luot')
    q.get_by_role('button', name=re.compile('Thay người ký của ô 3', re.I)).click(); q.wait_for_timeout(1000)
    code = sql("select employee_code from app_users where username='user.c.test'")[0][0]
    dlg = q.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('combobox').first.click(); q.wait_for_timeout(700)
    q.locator('input[placeholder]:visible').last.fill(code); q.wait_for_timeout(2500)
    q.get_by_role('option', name=re.compile(re.escape(code))).first.click(); q.wait_for_timeout(600); snap(q, '30-chon-nguoi-thay-the')
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); q.wait_for_timeout(1200)
    sign(q, 'dco.test1', 'QA Manager nghỉ việc; chuyển sang User C'); q.wait_for_timeout(7000); snap(q, '31-da-thay-nguoi-ky')
    d = api['dco.test1'].call('GET', f'/online-records/{RID}')
    names = {s['stepNo']: s['userName'] for s in d['chain']['steps']}
    check('step 3 now belongs to the replacement', names[3].startswith('User C'), names)
    code_, dd, t = api_sign('approver.test1', 'x')
    check('the replaced person can no longer sign', code_ == 403, f'{code_} {t[:100]}')
    code_, dd, t = api_sign('user.c.test', 'Người ký thay (bản 5)')
    check('the replacement signs', code_ == 200, f'{code_} {t[:150]}')
    code_, dd, t = api_sign('admin', 'Người ký thứ tư (bản 5)')
    check('the last signer signs and the update is approved', code_ == 200, f'{code_} {t[:150]}')
    d = api['admin'].call('GET', f'/online-records/{RID}')
    cur = d['currentVersion']
    check('approved with the replacement’s name on box 3', cur['status'] == 'APPROVED' and [s['userName'] for s in cur['signatures']][2].startswith('User C'), cur['signatures'])
    older = [v for v in d['versions'] if v['status'] == 'SUPERSEDED' and v['signatures']]
    check('the earlier approved version keeps the name of the person who signed it', older and any(s['userName'] == 'Approver Test 1' for s in older[0]['signatures']), [(v['versionNo'], [s['userName'] for s in v['signatures']]) for v in d['versions']])
    acts = [r[0] for r in sql(f"select distinct action_type from audit_logs where entity_id='{RID}'")]
    check('the Audit Trail has the replacement', 'ONLINE_RECORD_SIGNER_REPLACED' in acts, acts)
    qq = b.login('admin'); b.open(qq, f'/documents/online-records/{RID}', 9000)
    qq.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)).click(); qq.wait_for_timeout(9000); snap(qq, '32-lich-su-so-sanh-hai-ban')
    qq.get_by_role('tab', name=re.compile('Nhật Ký Kiểm Toán', re.I)).click(); qq.wait_for_timeout(5000); snap(qq, '33-nhat-ky-kiem-toan')
    summary(b)
