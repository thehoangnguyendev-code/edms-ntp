"""Chain step 5b (resumes step 26 at the replacement of the signer): a second update. The stamps are boxes again; deleting a box is refused at submission; the DCO replaces the QA Manager before that person signs; history keeps the old signer."""
from chain_common import *
RID = S['recordId']
api = {u: lib31.U(u) for u in ('user.a.test', 'dco.test1', 'approver.test1', 'admin', 'user.c.test')}


def api_sign(user, reason):
    return attempt(api[user], 'POST', f"/online-records/versions/{S['v2']}/sign", {'reason': reason, 'signatureToken': lib31.sign(api[user])})


with Browser() as b:
    S['v2'] = S.get('v2')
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
