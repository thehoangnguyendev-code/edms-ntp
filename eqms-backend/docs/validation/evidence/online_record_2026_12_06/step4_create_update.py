"""Step 4 (screen, admin): create the record from the Effective document, open it for update, type a new system in OnlyOffice, submit with basis and signature."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

api = lib31.U('admin')
with Browser() as b:
    p = b.login('admin')
    if not STATE.get('recordId'):
        b.open(p, f"/documents/{STATE['documentId']}", 9000)
        panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]'); panel.wait_for(); panel.scroll_into_view_if_needed(); p.wait_for_timeout(800)
        check('on the Effective document the setup is locked and Create Record is offered', button(p, 'Tạo Hồ sơ').count() == 1 and button(p, 'Lưu Cách sử dụng').count() == 0)
        shot(p, '04-tai-lieu-hieu-luc-nut-tao-ho-so')
        button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1000); shot(p, '05-hop-thoai-tao-ho-so')
        p.get_by_role('dialog').locator('visible=true').last.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
        record = api.call('GET', f"/online-records/settings/{STATE['documentId']}")['records']
        check('the record is created', len(record) == 1, record)
        save_state(recordId=record[0]['id'], recordNo=record[0]['recordNo'])
    else:
        b.open(p, f"/documents/online-records/{STATE['recordId']}", 9000)
    p.wait_for_timeout(9000)
    shot(p, '06-chi-tiet-ho-so-phien-ban-1')
    detail = api.call('GET', f"/online-records/{STATE['recordId']}")
    check('version 1 is the approved copy of the template', detail['currentVersion']['versionNo'] == 1 and detail['currentVersion']['status'] == 'APPROVED', detail['currentVersion'])
    code, d, t = lib31.attempt(api, 'POST', '/online-records', {'documentId': STATE['documentId'], 'name': 'second'})
    check('a second record is refused for a one-record document', code == 409 and 'ONLINE_RECORD_ALREADY_EXISTS' in t, f'{code} {t[:200]}')

    if detail['workingVersion']:
        # the first attempt typed one cell off: discard that working version (with a reason), then start again
        button(p, 'Bỏ Bản đang sửa').click(); p.wait_for_timeout(1000)
        d = p.get_by_role('dialog').locator('visible=true').last
        d.locator('textarea').fill('Gõ lệch ô trong lần chạy thử đầu'); p.wait_for_timeout(400); shot(p, '07a-bo-ban-dang-sua')
        d.get_by_role('button', name=re.compile(r'^(Bỏ|Huỷ bỏ|Loại bỏ|Discard)$', re.I)).last.click(); p.wait_for_timeout(5000)
        after_discard = api.call('GET', f"/online-records/{STATE['recordId']}")
        check('the working version is discarded and the approved one is unchanged', after_discard['workingVersion'] is None and after_discard['currentVersion']['versionNo'] == 1, after_discard['workingVersion'])
    button(p, 'Mở để Cập nhật').click()
    frame = p.frame_locator('iframe[name="frameEditor"]')
    frame.locator('#editor_sdk').wait_for(timeout=90000); p.wait_for_timeout(12000)
    shot(p, '07-onlyoffice-mo-de-cap-nhat')
    version = api.call('GET', f"/online-records/{STATE['recordId']}")['workingVersion']
    check('a working version is open', version and version['versionNo'] >= 2 and version['status'] == 'EDITING', version)

    # nothing typed yet: submitting is refused
    code, d, t = lib31.attempt(api, 'POST', f"/online-records/versions/{version['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api)})
    check('submitting without any change is refused', code == 409 and 'ONLINE_RECORD_NOTHING_CHANGED' in t, f'{code} {t[:200]}')

    # type in the editor: go to the end of the file, up into the last row of the table, to its last cell, Tab makes a new row
    got_it = frame.get_by_text('Got it', exact=True)
    if got_it.count(): got_it.first.click(); p.wait_for_timeout(800)
    box = p.locator('iframe[name="frameEditor"]').bounding_box()
    p.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.75); p.wait_for_timeout(1000)
    p.keyboard.press('Control+End'); p.wait_for_timeout(500); p.keyboard.press('ArrowUp'); p.wait_for_timeout(500)
    for _ in range(6): p.keyboard.press('End')
    # walk to the last cell of the last row, then Tab adds a row
    for _ in range(4): p.keyboard.press('Tab'); p.wait_for_timeout(200)
    p.keyboard.press('Tab'); p.wait_for_timeout(300); p.keyboard.press('Tab'); p.wait_for_timeout(500)
    for i, value in enumerate(('CS-003', 'BMS - Quản lý toà nhà', 'Cơ điện', '4', '05/12/2026')):
        p.keyboard.type(value, delay=60)
        if i < 4: p.keyboard.press('Tab')
        p.wait_for_timeout(400)
    p.wait_for_timeout(5000)
    shot(p, '08-da-go-them-he-thong-BMS')

    button(p, 'Gửi Phê duyệt').click(); p.wait_for_timeout(1000)
    d = p.get_by_role('dialog').locator('visible=true').last
    d.locator('textarea').fill('Báo cáo thẩm định BMS số VR-2026-015'); p.wait_for_timeout(400)
    shot(p, '09-nhap-can-cu')
    d.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); p.wait_for_timeout(1500)
    sign(p, 'admin', 'Thêm hệ thống BMS sau khi thẩm định'); shot_taken = False
    p.wait_for_timeout(1000); shot(p, '10-ky-dien-tu-gui')
    p.wait_for_timeout(25000)
    after = api.call('GET', f"/online-records/{STATE['recordId']}")
    w = after['workingVersion']
    check('submitted: the new version waits for approval with reason and basis', w and w['status'] == 'PENDING_APPROVAL' and 'VR-2026-015' in (w['basis'] or ''), w)
    shot(p, '11-da-gui-cho-phe-duyet')
    if w and w['status'] == 'PENDING_APPROVAL':
        check('the editor cannot approve his own update', after['capabilities']['approve'] is False, after['capabilities'])
        code, d_, t = lib31.attempt(api, 'POST', f"/online-records/versions/{w['id']}/approve", {'reason': 'self', 'signatureToken': lib31.sign(api)})
        check('approving by the editor is refused by the server', code == 403, f'{code} {t[:200]}')
        code, d_, t = lib31.attempt(api, 'GET', f"/online-records/versions/{w['id']}/edit-config")
        check('a submitted version can no longer be edited', code in (403, 409), f'{code} {t[:150]}')
    check('signature recorded', sql(f"select count(*) from electronic_signatures where entity_id='{STATE['recordId']}'")[0][0] != '0')
    summary(b)
