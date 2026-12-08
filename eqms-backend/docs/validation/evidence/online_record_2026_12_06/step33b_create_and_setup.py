"""Final run, part b: the DCO makes the record (two people may update it), puts the four signature boxes and names who signs each (nobody who updates)."""
import os
from chain_common import *
dco = lib31.U('dco.test1')
doc = S['documentId']
WHO = {2: 'approver.test1', 3: 'user.c.test', 4: 'admin'}
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def pick(p, username):
    code = sql(f"select employee_code from app_users where username='{username}'")[0][0]
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('combobox').first.click(); p.wait_for_timeout(700)
    p.locator('input[placeholder]:visible').last.fill(code); p.wait_for_timeout(2500)
    p.get_by_role('option', name=re.compile(re.escape(code))).first.click(); p.wait_for_timeout(600); dlg.get_by_role('heading').first.click(); p.wait_for_timeout(500)
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f'/documents/{doc}', 9000); shot(p, 'k01-tai-lieu-hieu-luc-co-nut-tao-ho-so')
    button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1200)
    pick(p, 'user.a.test'); pick(p, 'dco.test1')
    shot(p, 'k02-tao-ho-so-hai-nguoi-cap-nhat')
    p.get_by_role('dialog').locator('visible=true').last.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
    rec = dco.call('GET', f'/online-records/create-options/{doc}')['records']
    check('the record is made', len(rec) == 1, rec)
    keep(recordId=rec[0]['id'], recordNo=rec[0]['recordNo'])
    d = dco.call('GET', f"/online-records/{S['recordId']}")
    check('two people may update; nobody approves for the document', sorted(m['fullName'] for m in d['maintainerList']) == ['DCO Test 1', 'User A (DCO Test)'] and d['approverName'] is None, d['maintainerList'])
    check('without a signature chain the record cannot be opened for update yet', d['capabilities']['openForUpdate'] is False and d['capabilities']['setUpSignatures'] is True, d['capabilities'])
    shot(p, 'k03-ho-so-chua-co-chuoi-chu-ky')
    with p.context.expect_page() as popup:
        button(p, 'Thiết lập Chữ ký').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    d = dco.call('GET', f"/online-records/{S['recordId']}"); keep(setupVersionId=d['workingVersion']['id'])
    for n, x in enumerate((457, 700, 942, 1185), start=1):
        e.mouse.click(x, 895); e.wait_for_timeout(700)
        button(e, 'Chèn Ô ký').click(); e.wait_for_timeout(2500)
    e.wait_for_timeout(6000); shot(e, 'k04-bon-o-ky-da-chen-trong-trinh-soan-thao')
    boxes = dco.call('GET', f"/online-records/versions/{S['setupVersionId']}/boxes")
    check('four boxes', boxes['boxes'] == [1, 2, 3, 4] and boxes['problem'] == '', boxes)
    p.bring_to_front(); p.wait_for_timeout(800)
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(1500)
    button(p, 'Đọc lại Tệp').click(); p.wait_for_timeout(3500)
    for n, user in WHO.items():
        code = sql(f"select employee_code from app_users where username='{user}'")[0][0]
        p.get_by_label(f'Người ký ô {n}').click(); p.wait_for_timeout(700)
        p.locator('input[placeholder]:visible').last.fill(code); p.wait_for_timeout(2500)
        p.get_by_role('option', name=re.compile(re.escape(code))).first.click(); p.wait_for_timeout(600)
    p.wait_for_timeout(500); shot(p, 'k05-chon-nguoi-ky-nguoi-ky-khac-nguoi-cap-nhat')
    button(p, 'Lưu Chữ ký').click(); p.wait_for_timeout(3500)
    button(p, 'Kích hoạt Chuỗi Chữ ký').click(); p.wait_for_timeout(1200)
    sign(p, 'dco.test1', 'Thiết lập chuỗi chữ ký APD.0021.02'); p.wait_for_timeout(8000); e.close()
    d = dco.call('GET', f"/online-records/{S['recordId']}")
    check('the chain is active; the first box is whoever updates', d['chain']['status'] == 'ACTIVE' and d['chain']['steps'][0]['updater'] and d['capabilities']['openForUpdate'] is True, d['chain'])
    shot(p, 'k06-chuoi-chu-ky-da-kich-hoat')
    summary(b)
