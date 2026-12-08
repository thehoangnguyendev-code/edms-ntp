"""Chain step 2c: the DCO reads the file, chooses who signs each box and in which order, saves, and activates with a signature."""
from chain_common import *
api = lib31.U('dco.test1')
WHO = {2: ('dco.test1', 'Head of relative dept'), 3: ('approver.test1', 'QA Manager'), 4: ('admin', 'QM')}
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f"/documents/online-records/{S['recordId']}", 9000)
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(5000)
    snap(p, '08-tab-chu-ky-doc-tep')
    check('four boxes are read from the file', p.get_by_text('{{SIGN:4}}', exact=True).count() == 1)
    for n, (user, label) in WHO.items():
        code = sql(f"select employee_code from app_users where username='{user}'")[0][0]
        p.get_by_label(f'Người ký ô {n}').click(); p.wait_for_timeout(700)
        p.locator('input[placeholder]:visible').last.fill(code); p.wait_for_timeout(2500)
        p.get_by_role('option', name=re.compile(re.escape(code))).first.click(); p.wait_for_timeout(600)
    p.wait_for_timeout(500); snap(p, '09-chon-nguoi-ky-va-thu-tu')
    button(p, 'Lưu Chữ ký').click(); p.wait_for_timeout(3500); snap(p, '10-da-luu-chu-ky')
    steps = api.call('GET', f"/online-records/{S['recordId']}")['chain']['steps']
    print(steps)
    check('saved: four steps, the first is whoever updates', len(steps) == 4 and steps[0]['updater'] and [s['userName'] for s in steps[1:]] == ['DCO Test 1', 'Approver Test 1', 'Nguyen The Hoang'], steps)
    button(p, 'Kích hoạt Chuỗi Chữ ký').click(); p.wait_for_timeout(1200)
    sign(p, 'dco.test1', 'Thiết lập chuỗi chữ ký APD.0021.02'); p.wait_for_timeout(8000); snap(p, '11-da-kich-hoat')
    d = api.call('GET', f"/online-records/{S['recordId']}")
    check('active: the file with boxes is the approved version, nothing is being updated', d['chain']['status'] == 'ACTIVE' and d['workingVersion'] is None and d['currentVersion']['versionNo'] == 2, d['chain'])
    acts = [r[0] for r in sql(f"select distinct action_type from audit_logs where entity_id='{S['recordId']}'")]
    check('the Audit Trail has the setup, the configuration and the activation', all(x in acts for x in ('ONLINE_RECORD_CHAIN_SETUP_STARTED', 'ONLINE_RECORD_CHAIN_CONFIGURED', 'ONLINE_RECORD_CHAIN_ACTIVATED')), acts)
    summary(b)
