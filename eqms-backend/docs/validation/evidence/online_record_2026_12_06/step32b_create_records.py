"""One-by-one run, part b: the DCO makes records from the Effective document on the screen: the first record, then a second one after the warning. Negative checks by API."""
import os
from chain_common import *
dco = lib31.U('dco.test1'); a = lib31.U('user.a.test')
doc = S['documentId']
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def pick_updater(p, username):
    code = sql(f"select employee_code from app_users where username='{username}'")[0][0]
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('combobox').first.click(); p.wait_for_timeout(700)
    p.locator('input[placeholder]:visible').last.fill(code); p.wait_for_timeout(2500)
    p.get_by_role('option', name=re.compile(re.escape(code))).first.click(); p.wait_for_timeout(600); dlg.get_by_role('heading').first.click(); p.wait_for_timeout(500)
# the user who may not create (a plain updater) and the type that does not allow it
ap = lib31.U('approver.test1')
code, d, txt = attempt(ap, 'POST', '/online-records', {'documentId': doc, 'name': 'x', 'updaterUserIds': [a.user['id']], 'appendOnly': False})
check('refused: a person without the permission to manage records (approver.test1)', code == 403, f'{code} {txt[:100]}')
opts = dco.call('GET', f'/online-records/create-options/{doc}')
check('the DCO may create: the type allows it, the Word file is Effective, no record yet', opts['canCreate'] and opts['typeAllowsRecords'] and opts['hasEffectiveTemplate'] and opts['records'] == [], opts)
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f'/documents/{doc}', 9000)
    check('the button Create Record is on the document', button(p, 'Tạo Hồ sơ').count() == 1)
    shot(p, 'h01-tai-lieu-co-nut-tao-ho-so')
    button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1200)
    check('no warning for the first record', p.get_by_text('Tài liệu này đã có hồ sơ').count() == 0)
    pick_updater(p, 'user.a.test')
    shot(p, 'h02-tao-ho-so-dau-tien')
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
    first = dco.call('GET', f'/online-records/create-options/{doc}')['records']
    check('the first record is made and the screen shows it', len(first) == 1 and '/online-records/' in p.url, (first, p.url))
    d1 = dco.call('GET', f"/online-records/{first[0]['id']}")
    check('who updates: the one chosen', [m['fullName'] for m in d1['maintainerList']] == ['User A (DCO Test)'], d1['maintainerList'])
    shot(p, 'h03-ho-so-dau-tien')
    # a second one: the warning first
    b.open(p, f'/documents/{doc}', 9000)
    button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1200)
    check('the second record asks first', p.get_by_text('Tài liệu này đã có hồ sơ').count() == 1)
    shot(p, 'h04-canh-bao-da-co-ho-so')
    p.get_by_role('button', name=re.compile('^Tiếp tục$')).click(); p.wait_for_timeout(1000)
    dlg = p.get_by_role('dialog').locator('visible=true').last
    check('the name is needed from the second record on', dlg.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).is_disabled())
    dlg.get_by_role('textbox').first.fill('Thiết bị 02 - Máy chủ'); p.wait_for_timeout(300)
    pick_updater(p, 'user.a.test')
    dlg.get_by_text('Chỉ được thêm', exact=True).click(); p.wait_for_timeout(300)
    shot(p, 'h05-tao-ho-so-thu-hai')
    dlg.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
    both = dco.call('GET', f'/online-records/create-options/{doc}')['records']
    check('two records, numbered in order', [r['recordNo'] for r in both] == [f"{S['number']}-R01", f"{S['number']}-R02"], both)
    second = [r for r in both if r['recordNo'].endswith('R02')][0]
    d2 = dco.call('GET', f"/online-records/{second['id']}")
    check('the second record takes additions only; the first does not', d2['appendOnly'] is True and d1['appendOnly'] is False, (d1['appendOnly'], d2['appendOnly']))
    shot(p, 'h06-ho-so-thu-hai')
    keep(recordId=first[0]['id'], recordNo=first[0]['recordNo'], recordId2=second['id'], recordNo2=second['recordNo'])
    summary(b)
