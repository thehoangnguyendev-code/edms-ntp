"""Footer run, part b: the buttons of the Signatures tab sit in the footer, only on that tab and only when they can be used (DCO, record of the new document)."""
import os
from chain_common import *
api = lib31.U('dco.test1')
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def footer_buttons(p):
    return [t.strip() for t in p.locator('div.empty\:hidden button:visible').all_inner_texts()]
WHO = {2: 'dco.test1', 3: 'approver.test1', 4: 'admin'}
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f"/documents/online-records/{S['recordId']}", 9000)
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(2500)
    check('no signature chain yet: the footer has no button', footer_buttons(p) == [], footer_buttons(p)); shot(p, 'f01-chua-co-chuoi-chan-trang-trong')
    p.get_by_role('tab', name=re.compile('Thông tin chung', re.I)).click(); p.wait_for_timeout(1500)
    check('another tab: no signature button in the footer', footer_buttons(p) == [], footer_buttons(p))
    with p.context.expect_page() as popup:
        button(p, 'Thiết lập Chữ ký').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    keep(setupVersionId=api.call('GET', f"/online-records/{S['recordId']}")['workingVersion']['id'])
    p.bring_to_front(); p.wait_for_timeout(1500)
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(2500)
    check('setup open, no box in the file: only Read the File Again', footer_buttons(p) == ['Đọc lại Tệp'], footer_buttons(p)); shot(p, 'f02-chua-co-o-ky-chi-co-doc-lai-tep')
    for n, x in enumerate((457, 700, 942, 1185), start=1):
        e.mouse.click(x, 895); e.wait_for_timeout(700)
        button(e, 'Chèn Ô ký').click(); e.wait_for_timeout(2500)
    e.wait_for_timeout(6000); shot(e, 'f03-bon-o-ky-da-chen')
    p.bring_to_front(); p.wait_for_timeout(800); button(p, 'Đọc lại Tệp').click(); p.wait_for_timeout(3000)
    check('four boxes read, nobody chosen: still only Read the File Again', footer_buttons(p) == ['Đọc lại Tệp'], footer_buttons(p)); shot(p, 'f04-doc-duoc-4-o-chua-chon-nguoi-ky')
    for n, user in WHO.items():
        code = sql(f"select employee_code from app_users where username='{user}'")[0][0]
        p.get_by_label(f'Người ký ô {n}').click(); p.wait_for_timeout(700)
        p.locator('input[placeholder]:visible').last.fill(code); p.wait_for_timeout(2500)
        p.get_by_role('option', name=re.compile(re.escape(code))).first.click(); p.wait_for_timeout(600)
    p.wait_for_timeout(600)
    check('everything chosen, not saved: Read the File Again and Save Signatures', footer_buttons(p) == ['Đọc lại Tệp', 'Lưu Chữ ký'], footer_buttons(p)); shot(p, 'f05-da-chon-het-co-nut-luu')
    button(p, 'Lưu Chữ ký').click(); p.wait_for_timeout(3500)
    check('saved: Read the File Again and Activate Signature Chain', footer_buttons(p) == ['Đọc lại Tệp', 'Kích hoạt Chuỗi Chữ ký'], footer_buttons(p)); shot(p, 'f06-da-luu-co-nut-kich-hoat')
    button(p, 'Kích hoạt Chuỗi Chữ ký').click(); p.wait_for_timeout(1200)
    sign(p, 'dco.test1', 'Thiết lập chuỗi chữ ký'); p.wait_for_timeout(8000)
    d = api.call('GET', f"/online-records/{S['recordId']}")
    check('active: the chain is in force and the footer is empty', d['chain']['status'] == 'ACTIVE' and footer_buttons(p) == [], (d['chain']['status'], footer_buttons(p))); shot(p, 'f07-da-kich-hoat-chan-trang-trong')
    e.close()
    summary(b)
