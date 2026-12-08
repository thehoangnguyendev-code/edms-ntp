"""Step 12: (A) the setup chosen on a new document waits and comes into force when its revision becomes Effective; (B) screens: list filters and row menu, general information first,
history with the comparison of versions, no UUID in the address; (C) a person only named on a document finds the menu."""
import json, subprocess, shutil
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql, attempt

main = json.load(open(os.path.join(HERE, 'state_apd2375.json'), encoding='utf-8'))
try:
    subprocess.run([sys.executable, os.path.join(HERE, 'prepare_apd.py')], check=True)
    new = json.load(open(os.path.join(HERE, 'state.json'), encoding='utf-8'))
    api, approver = lib31.U('admin'), lib31.U('approver.test1')
    did = new['documentId']
    api.call('PUT', f'/online-records/settings/{did}', {'mode': 'SINGLE', 'approverUserId': approver.user['id'], 'maintainerUserIds': [api.user['id']], 'appendOnly': False})
    s = api.call('GET', f'/online-records/settings/{did}')
    check('chosen on a draft: it waits, nothing is in force', s['pending'] and s['inForce']['mode'] == 'NONE' and s['mode'] == 'SINGLE', s)
    if not new.get('revisionId'):
        new['revisionId'] = api.call('POST', f'/documents/{did}/revisions', {})['id']
    json.dump(new, open(os.path.join(HERE, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    r = subprocess.run([sys.executable, os.path.join(HERE, 'step3_effective.py')], capture_output=True, text=True, encoding='utf-8')
    print(r.stdout[-600:], r.stderr[-600:])
    s = api.call('GET', f'/online-records/settings/{did}')
    check('Effective: the setup is in force and nothing waits', not s['pending'] and s['inForce']['mode'] == 'SINGLE' and s['canCreate'], s)
    applied = sql(f"select count(*) from audit_logs where entity_id='{did}' and action_type='ONLINE_RECORD_SETTINGS_APPLIED'")[0][0]
    check('the Audit Trail records that it came into force', applied == '1', applied)
finally:
    shutil.copy(os.path.join(HERE, 'state_apd2375.json'), os.path.join(HERE, 'state.json'))

RID = main['recordId']
UUID = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
with Browser() as b:
    p = b.login('admin')
    b.open(p, '/documents/online-records', 9000)
    check('the list has the new columns', all(p.get_by_text(t, exact=False).count() for t in ('Số Bản sửa đổi', 'Người cập nhật cuối', 'Thời điểm cập nhật cuối')))
    shot(p, '43-danh-sach-bo-loc-va-cot-moi')
    p.get_by_role('button', name='Thao tác khác').first.click(); p.wait_for_timeout(1000); shot(p, '44-menu-thao-tac'); p.keyboard.press('Escape')
    p.get_by_role('button', name=re.compile(main['recordNo'])).first.click(); p.wait_for_timeout(7000)
    check('the address of a record shows no UUID', not UUID.search(p.url), p.url)
    first = p.get_by_role('tab').filter(has_text=re.compile('Thông Tin Chung|Nội Dung|Lịch Sử', re.I)).first.inner_text()
    check('General Information is the first tab', 'thông tin chung' in first.lower(), first)
    shot(p, '45-thong-tin-chung')
    p.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)).click(); p.wait_for_timeout(1500)
    # the latest approved version that has one before it
    p.locator('ol button').filter(has_text='Phiên bản 7').first.click()
    p.wait_for_timeout(25000)
    check('a version opens with its changes since the one before', p.get_by_text('Thay đổi so với phiên bản 6', exact=False).count() == 1 and p.get_by_text(re.compile(r'^Thêm \d+, sửa \d+, xoá \d+$')).count() == 1)
    shot(p, '46-lich-su-so-sanh')
    p.locator('iframe[name="frameEditor"]').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500); shot(p, '47-lich-su-file-co-dau-thay-doi')
    detail = api.call('GET', f'/online-records/{RID}')
    v = {x['versionNo']: x['id'] for x in detail['versions']}
    d = api.call('GET', f"/online-records/versions/{v[7]}/difference?baseVersionId={v[1]}")
    check('two versions far apart can be compared', len(d['changes']) >= 3, d)
    with p.context.expect_page() as opened:
        b.open(p, f'/documents/online-records/{RID}', 7000) if False else p.evaluate(f"window.open('/documents/online-records/{RID}/edit', '_blank')")
    tab = opened.value; tab.wait_for_timeout(12000)
    check('the address of the editor tab shows no UUID', not UUID.search(tab.url), tab.url)
    print(p.url, tab.url)
    a = b.login('approver.test1')
    b.open(a, '/dashboard', 9000)
    a.get_by_text('Kiểm soát Tài liệu').first.click(); a.wait_for_timeout(1500)
    check('a person only named on a document finds the menu', a.get_by_text(re.compile('^Hồ sơ Trực tuyến$', re.I)).locator('visible=true').count() == 1)
    summary(b)
