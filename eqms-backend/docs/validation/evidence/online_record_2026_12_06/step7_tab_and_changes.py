"""Step 7 (screen): the editor opens in a tab of its own over the whole page; an approved value is changed, an approved sentence removed and text added; submitting lists them and asks
for a reason for the change and the removal; the approver sees the list. Then "additions only" (switched on this test record by SQL, switched off again) refuses a change."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

api = lib31.U('admin')
RID = STATE['recordId']; PATH = f'/documents/online-records/{RID}'
INTRO = 'Phụ lục thử nghiệm (dữ liệu giả, chỉ dùng trên DEV).'


def ready(tab):
    f = tab.frame_locator('iframe[name="frameEditor"]'); f.locator('#editor_sdk').wait_for(timeout=90000); tab.wait_for_timeout(12000)
    got = f.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); tab.wait_for_timeout(800)
    return f


def replace_all(tab, f, find, repl):
    box = tab.locator('iframe[name="frameEditor"]').bounding_box()
    tab.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.5); tab.wait_for_timeout(500)
    tab.keyboard.press('Control+Home'); tab.keyboard.press('Control+h'); tab.wait_for_timeout(1500)
    inputs = f.locator('input[type=text]:visible')
    first = f.get_by_placeholder(re.compile('^Find', re.I)).locator('visible=true').first
    second = f.get_by_placeholder(re.compile('^Replace', re.I)).locator('visible=true').first
    first.fill(find); tab.wait_for_timeout(1500); second.fill(repl); tab.wait_for_timeout(500)
    f.get_by_role('button', name=re.compile('^Replace all$', re.I)).locator('visible=true').first.click(); tab.wait_for_timeout(2500)
    ok = f.get_by_role('button', name=re.compile('^(OK|Close)$', re.I)).locator('visible=true')
    if ok.count(): ok.first.click(); tab.wait_for_timeout(800)
    tab.keyboard.press('Escape'); tab.wait_for_timeout(800)


with Browser() as b:
    p = b.login('admin')
    b.open(p, PATH, 12000)
    with p.context.expect_page() as opened:
        button(p, 'Tiếp tục Cập nhật' if api.call('GET', f'/online-records/{RID}')['workingVersion'] else 'Mở để Cập nhật').click()
    tab = opened.value; tab.set_default_timeout(30000); tab.on('pageerror', lambda e: b.errors.append(f'editor tab: {e}'))
    f = ready(tab)
    box = tab.locator('iframe[name="frameEditor"]').bounding_box()
    check('the editor is in a new tab and fills it', tab.url.endswith('/edit') and box['width'] >= 1590 and box['height'] >= 900, (tab.url, box))
    shot(tab, '27-tab-moi-onlyoffice-toan-man-hinh')
    replace_all(tab, f, 'EQMS', 'EQMS (phiên bản 2)')
    replace_all(tab, f, INTRO, '')
    tab.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.5); tab.keyboard.press('Control+End'); tab.keyboard.press('Enter')
    tab.keyboard.type('Ghi chú bổ sung: rà soát danh mục hằng năm.', delay=50); tab.wait_for_timeout(4000)
    shot(tab, '28-da-sua-xoa-them')

    button(tab, 'Gửi Phê duyệt').click()
    d = tab.get_by_role('dialog').locator('visible=true').last
    d.get_by_text(re.compile(r'^Thêm \d+, sửa \d+, xoá \d+$')).wait_for(timeout=60000); tab.wait_for_timeout(1500)
    shot(tab, '29-bang-thay-doi-truoc-khi-gui')
    w = api.call('GET', f'/online-records/{RID}')['workingVersion']
    listed = api.call('GET', f"/online-records/versions/{w['id']}/changes")['changes']
    print([(c['kind'], c['place'], [(x['before'], x['after']) for x in c['fields']]) for c in listed])
    kinds = [c['kind'] for c in listed]
    check('changed, removed and added are all listed', {'MODIFIED', 'REMOVED', 'ADDED'} <= set(kinds), kinds)
    go = d.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I))
    d.locator('textarea').last.fill('Rà soát danh mục năm 2026')
    check('without reasons for the change and the removal one cannot go on', go.is_disabled())
    code, _, t = lib31.attempt(api, 'POST', f"/online-records/versions/{w['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api), 'changeReasons': {}})
    check('the server refuses a submission without them', code == 409 and 'ONLINE_RECORD_CHANGE_REASON_REQUIRED' in t, f'{code} {t[:150]}')

    sql(f"update online_record_settings set append_only = true where document_id='{STATE['documentId']}'")
    try:
        code, _, t = lib31.attempt(api, 'POST', f"/online-records/versions/{w['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api), 'changeReasons': {c['key']: 'x' for c in listed}})
        check('additions only: a change or removal is refused even with reasons', code == 409 and 'ONLINE_RECORD_ONLY_ADDITIONS' in t, f'{code} {t[:150]}')
        d.get_by_role('button', name=re.compile('^(Hủy|Huỷ|Đóng|Cancel)$', re.I)).first.click(); tab.wait_for_timeout(1000)
        button(tab, 'Gửi Phê duyệt').click(); tab.get_by_text(re.compile('Hồ sơ này chỉ được thêm')).wait_for(timeout=60000); tab.wait_for_timeout(1000)
        shot(tab, '30-chi-duoc-them-bi-chan')
        d = tab.get_by_role('dialog').locator('visible=true').last
        d.get_by_role('button', name=re.compile('^(Hủy|Huỷ|Đóng|Cancel)$', re.I)).first.click(); tab.wait_for_timeout(1000)
    finally:
        sql(f"update online_record_settings set append_only = false where document_id='{STATE['documentId']}'")

    button(tab, 'Gửi Phê duyệt').click()
    d = tab.get_by_role('dialog').locator('visible=true').last
    d.get_by_text(re.compile(r'^Thêm \d+, sửa \d+, xoá \d+$')).wait_for(timeout=60000); tab.wait_for_timeout(1000)
    areas = d.locator('textarea')
    for i in range(areas.count() - 1): areas.nth(i).fill('Cập nhật theo biên bản rà soát' if i == 0 else 'Câu ghi chú thử không còn cần')
    areas.last.fill('Biên bản rà soát danh mục RS-2026-12')
    shot(tab, '31-nhap-ly-do-tung-muc')
    d.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); tab.wait_for_timeout(1500)
    sign(tab, 'admin', 'Rà soát danh mục'); tab.wait_for_timeout(8000)
    shot(tab, '32-tab-soan-thao-sau-khi-gui')
    detail = api.call('GET', f'/online-records/{RID}'); w = detail['workingVersion']
    check('submitted, the list is kept with the reasons', w['status'] == 'PENDING_APPROVAL' and all(c['reason'] for c in w['changes'] if c['kind'] != 'ADDED'), w.get('changes'))
    logged = sql(f"select count(*) from audit_log_changes c join audit_logs a on a.id=c.audit_log_id where a.entity_id='{RID}' and a.action_type='ONLINE_RECORD_SUBMITTED' and c.field_name like 'Table%'") if False else None

    p.bring_to_front(); p.evaluate("window.dispatchEvent(new Event('focus'))"); p.wait_for_timeout(5000)
    check('the record tab shows the new stage on coming back', p.get_by_text('Chờ Phê duyệt', exact=False).count() >= 1)

    a = b.login('approver.test1')
    b.open(a, PATH, 14000)
    check('the approver sees the list of changes', a.get_by_text(re.compile(r'^Thêm \d+, sửa \d+, xoá \d+$')).count() == 1)
    shot(a, '33-nguoi-duyet-thay-bang-thay-doi')
    button(a, 'Xem Thay đổi').scroll_into_view_if_needed(); button(a, 'Xem Thay đổi').click(); a.wait_for_timeout(22000)
    a.locator('iframe[name="frameEditor"]').first.scroll_into_view_if_needed(); a.wait_for_timeout(1500); shot(a, '34-file-so-sanh-co-sua-va-xoa')
    button(a, 'Phê duyệt Cập nhật').click(); a.wait_for_timeout(1200)
    sign(a, 'approver.test1', 'Đã đối chiếu từng thay đổi'); a.wait_for_timeout(8000)
    done = api.call('GET', f'/online-records/{RID}')
    check('approved', done['workingVersion'] is None and done['currentVersion']['versionNo'] == w['versionNo'], done['workingVersion'])
    summary(b)
