"""Replace the person who updates (record APD.2380-R01 of the footer run): negative checks by API, then the DCO does it on the screen with a reason and a signature; the document is not touched."""
import os, re
from chain_common import *
dco = lib31.U('dco.test1'); a = lib31.U('user.a.test')
rid = S['recordId']
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
me = a.user['id']; dco_id = dco.user['id']
body = lambda f, t, reason='Nghỉ việc': {'fromUserId': f, 'toUserId': t, 'reason': reason, 'signatureToken': lib31.sign(dco)}
# negative checks
cur = [m['id'] for m in dco.call('GET', f'/online-records/{rid}')['maintainerList']]
if cur != [me]:   # a first run of this script already moved the work to the DCO: give it back to the updater
    dco.call('PUT', f'/online-records/{rid}/updater', body(cur[0], me, 'Test: back to the first updater')); print('restored the first updater')
for name, f, t in (('the same person', me, me), ('a person who does not update', lib31.U('admin').user['id'], dco_id), ):
    code, d, txt = attempt(dco, 'PUT', f'/online-records/{rid}/updater', body(f, t))
    check(f'refused: {name}', code == 400, f'{code} {txt[:120]}')
# an update being worked on blocks the replacement
opened = a.call('POST', f'/online-records/{rid}/open', {})
code, d, txt = attempt(dco, 'PUT', f'/online-records/{rid}/updater', body(me, dco_id))
check('refused while the person has an update being worked on', code == 409 and 'HAS_WORKING_VERSION' in txt, f'{code} {txt[:140]}')
wv = opened['workingVersion']['id']
code, d, txt = attempt(a, 'POST', f'/online-records/versions/{wv}/discard', {'reason': 'Test', 'signatureToken': lib31.sign(a)})
check('the working version is discarded', code == 200, f'{code} {txt[:140]}')
count = lambda: int(sql(f"select count(*) from audit_logs where action_type='ONLINE_RECORD_UPDATER_REPLACED' and entity_id in ('{rid}','{S['documentId']}')")[0][0])
before = count()
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f'/documents/online-records/{rid}', 9000)
    check('the link is on the screen for the DCO', p.get_by_text('Thay Người Cập Nhật', exact=True).count() == 1)
    shot(p, 'g01-thong-tin-chung-co-lien-ket-thay')
    p.get_by_text('Thay Người Cập Nhật', exact=True).click(); p.wait_for_timeout(1200)
    code_dco = sql("select employee_code from app_users where username='dco.test1'")[0][0]
    p.get_by_label('Người cập nhật mới').click(); p.wait_for_timeout(700)
    p.locator('input[placeholder]:visible').last.fill(code_dco); p.wait_for_timeout(2500)
    p.get_by_role('option', name=re.compile(re.escape(code_dco))).first.click(); p.wait_for_timeout(700)
    shot(p, 'g02-chon-nguoi-moi')
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); p.wait_for_timeout(1200)
    sign(p, 'dco.test1', 'Nhân viên IT cũ nghỉ việc, giao cho người khác'); p.wait_for_timeout(6000)
    shot(p, 'g03-da-thay')
    d = dco.call('GET', f'/online-records/{rid}')
    check('the new person updates; the old one does not', [m['id'] for m in d['maintainerList']] == [dco_id], d['maintainerList'])
    check('the new person may open it for update', d['capabilities']['openForUpdate'] is True, d['capabilities'])
    check('the old person may not open it for update any more', a.call('GET', f'/online-records/{rid}')['capabilities']['openForUpdate'] is False)
    check('the Audit Trail has it on the record and on the document (one entry, on the record)', count() - before == 1, count() - before)
    b.open(p, f'/documents/online-records/{rid}', 8000); p.get_by_role('tab', name=re.compile('Nhật ký kiểm toán', re.I)).click(); p.wait_for_timeout(3500)
    shot(p, 'g04-nhat-ky-kiem-toan')
    summary(b)
