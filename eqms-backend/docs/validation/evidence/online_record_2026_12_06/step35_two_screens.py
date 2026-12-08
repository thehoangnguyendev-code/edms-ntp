"""Two screens of a record: the viewing screen (few buttons) and the work screen (buttons in the footer by tab and state). Record APD.2386-R01 (waits for the second signature) and APD.2379-R01 (approved, all signed)."""
import os, json
from chain_common import *
R_WAIT = json.load(open(os.path.join(HERE, 'chain_state_final.json')))['recordId']   # APD.2386-R01
R_DONE = S['recordId']                                                                 # APD.2379-R01
def shot(page, name):
    f = page.get_by_test_id('online-record-footer')
    if f.count(): f.scroll_into_view_if_needed(); page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def footer(p):
    loc = p.get_by_test_id('online-record-footer')
    return [t.strip() for t in loc.locator('button:visible').all_inner_texts()] if loc.count() else []
def header_buttons(p):
    return [t.strip() for t in p.locator('main button:visible, header button:visible').all_inner_texts() if t.strip() in ('Quay lại', 'Xử lý')]
with Browser() as b:
    q = b.login('approver.test1')
    b.open(q, f'/documents/online-records/{R_WAIT}', 9000)
    check('viewing screen: URL has no /work and no UUID', '/work' not in q.url and re.search(r'[0-9a-f]{8}-[0-9a-f]{4}-', q.url) is None, q.url)
    check('viewing screen: the title is Online Record Details; footer has no button', q.get_by_text('Chi tiết Hồ sơ Trực tuyến').count() >= 1 and footer(q) == [], footer(q))
    check('viewing screen: Back and Process only (the signer has something to do)', button(q, 'Xử lý').count() == 1 and button(q, 'Ký').count() == 0 and button(q, 'Trả lại').count() == 0)
    shot(q, 'p01-man-hinh-chi-tiet-chi-xem')
    button(q, 'Xử lý').click(); q.wait_for_timeout(5000)
    check('work screen: URL ends with /work, no UUID', q.url.rstrip('/').endswith('/work') and re.search(r'[0-9a-f]{8}-[0-9a-f]{4}-', q.url) is None, q.url)
    check('work screen: the title is Process Online Record and the breadcrumb has the record screen', q.get_by_text('Xử lý Hồ sơ Trực tuyến').count() >= 1 and q.get_by_text('Chi tiết Hồ sơ Trực tuyến').count() >= 1)
    q.get_by_role('tab', name=re.compile('Nội dung', re.I)).click(); q.wait_for_timeout(3000)
    check('work screen, Content tab, waiting for this signer: Back, Send Back, Sign (primary last)', footer(q) == ['Quay lại', 'Trả lại', 'Ký'], footer(q))
    shot(q, 'p02-man-hinh-xu-ly-tab-noi-dung-cho-ky')
    q.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); q.wait_for_timeout(2500)
    check('work screen, Signatures tab, nothing to set up: Back only', footer(q) == ['Quay lại'], footer(q))
    q.get_by_role('tab', name=re.compile('Thông tin chung', re.I)).click(); q.wait_for_timeout(1500)
    check('work screen, General tab: only Back', footer(q) == ['Quay lại'], footer(q))
    # a signer whose turn has not come, without the permission to manage: nothing to do, the work address leads back to the viewing screen
    c = b.login('user.c.test')
    c.goto(f"{b.base if hasattr(b, 'base') else ''}" + q.url.split('/documents/')[0] + f'/documents/online-records/{R_WAIT}/work') if False else None
    b.open(c, f'/documents/online-records/{R_WAIT}', 7000)
    check('a signer whose turn has not come sees no Process button', button(c, 'Xử lý').count() == 0 and button(c, 'Ký').count() == 0)
    path = q.url.split('/work')[0] + '/work'
    c.goto(path); c.wait_for_timeout(6000)
    check('the work address of somebody with nothing to do leads to the viewing screen', not c.url.rstrip('/').endswith('/work'), c.url)
    shot(c, 'p03-khong-co-viec-chuyen-ve-man-hinh-xem')
    # approved record, the updater
    a = b.login('user.a.test')
    b.open(a, f'/documents/online-records/{R_DONE}', 8000)
    check('approved record, viewing screen of the updater: Back and Process', button(a, 'Xử lý').count() == 1 and footer(a) == [])
    button(a, 'Xử lý').click(); a.wait_for_timeout(4500)
    a.get_by_role('tab', name=re.compile('Nội dung', re.I)).click(); a.wait_for_timeout(2500)
    check('work screen, nobody updating: Back, Open to Update', footer(a) == ['Quay lại', 'Mở để Cập nhật'], footer(a))
    shot(a, 'p04-ho-so-da-duyet-nut-mo-de-cap-nhat')
    a.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); a.wait_for_timeout(2500)
    check('work screen, Signatures tab, all signed: Back, Export PDF', footer(a) == ['Quay lại', 'Xuất PDF'], footer(a))
    shot(a, 'p05-tab-chu-ky-xuat-pdf')
    a.get_by_role('tab', name=re.compile('Nội dung', re.I)).click(); a.wait_for_timeout(1500)
    with a.context.expect_page() as popup:
        button(a, 'Mở để Cập nhật').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    check('the editor address is /work/file and has no UUID', '/work/file' in e.url and re.search(r'[0-9a-f]{8}-[0-9a-f]{4}-', e.url) is None, e.url)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    a.bring_to_front(); a.wait_for_timeout(5000)
    check('updating, nothing typed yet: Back, Discard, Hand Over?, Continue Updating (no Submit)', 'Gửi phê duyệt' not in footer(a) and 'Tiếp tục Cập nhật' in footer(a) and 'Bỏ Bản đang sửa' in footer(a), footer(a))
    shot(a, 'p06-dang-cap-nhat-chua-co-thay-doi-chua-co-nut-gui')
    e.mouse.click(361, 790); e.wait_for_timeout(800)
    for i, value in enumerate(('3', 'Hệ thống HPLC', 'HPLC-001')):
        e.keyboard.type(value, delay=40)
        if i < 2: e.keyboard.press('Tab')
        e.wait_for_timeout(250)
    e.wait_for_timeout(6000); e.close()
    a.bring_to_front(); a.wait_for_timeout(40000)   # the editor saves the file a few seconds after it is closed; the screen asks again every 4 seconds
    check('after the file changed: Submit for Approval appears (primary, last)', footer(a)[-1:] == ['Gửi phê duyệt'], footer(a))
    shot(a, 'p07-da-co-thay-doi-hien-nut-gui-phe-duyet')
    button(a, 'Bỏ Bản đang sửa').click(); a.wait_for_timeout(1000)
    a.get_by_role('dialog').locator('visible=true').last.locator('textarea').fill('Kiểm thử, bỏ bản này'); a.wait_for_timeout(300)
    a.get_by_role('dialog').locator('visible=true').last.get_by_role('button', name=re.compile('^Bỏ$')).click(); a.wait_for_timeout(4000)
    check('discarded: back to Back, Open to Update', footer(a) == ['Quay lại', 'Mở để Cập nhật'], footer(a))
    summary(b)
