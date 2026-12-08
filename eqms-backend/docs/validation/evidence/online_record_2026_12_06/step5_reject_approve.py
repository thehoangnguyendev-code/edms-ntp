"""Step 5 (screen): approver.test1 opens the waiting update from the notification list / the record, looks at the proposed version and the changes, sends it back; admin updates and submits again;
approver.test1 approves. Then history, general information and Audit Trail are looked at."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

api, qa = lib31.U('admin'), lib31.U('approver.test1')
RID = STATE['recordId']; PATH = f'/documents/online-records/{RID}'
with Browser() as b:
    a = b.login('approver.test1')
    code, d, t = lib31.attempt(qa, 'GET', '/notifications?page=1&limit=10')
    notes = (d or {}).get('data') or (d or {}).get('items') or (d or {}).get('content') or []
    check('the approver was told that the update waits', any(STATE['recordNo'] in json.dumps(n, ensure_ascii=False) for n in notes), [n.get('title') for n in notes][:3])
    b.open(a, PATH, 12000)
    check('the approver may approve and send back, not edit', button(a, 'Phê duyệt Cập nhật').count() == 1 and button(a, 'Trả lại').count() == 1 and button(a, 'Mở để Cập nhật').count() == 0)
    a.wait_for_timeout(6000); shot(a, '12-nguoi-duyet-xem-ban-de-nghi')
    button(a, 'Xem Thay đổi').click(); a.wait_for_timeout(20000); shot(a, '13-nguoi-duyet-xem-thay-doi')
    w = qa.call('GET', f'/online-records/{RID}')['workingVersion']
    code, d, t = lib31.attempt(qa, 'GET', f"/online-records/versions/{w['id']}/edit-config")
    check('the approver cannot open the editor', code == 403, f'{code} {t[:150]}')
    button(a, 'Trả lại').click(); a.wait_for_timeout(1200)
    sign(a, 'approver.test1', 'Bổ sung tên nhà cung cấp trong tên hệ thống'); a.wait_for_timeout(5000)
    back = api.call('GET', f'/online-records/{RID}')['workingVersion']
    check('sent back with the reason, the version is editable again', back['status'] == 'EDITING' and 'nhà cung cấp' in (back['rejectReason'] or ''), back)
    shot(a, '14-da-tra-lai')

    p = b.login('admin')
    b.open(p, PATH, 9000); shot(p, '15-nguoi-sua-thay-ly-do-tra-lai')
    button(p, 'Tiếp tục Cập nhật').click()
    frame = p.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); p.wait_for_timeout(12000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); p.wait_for_timeout(800)
    box = p.locator('iframe[name="frameEditor"]').bounding_box()
    p.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.8); p.wait_for_timeout(800)
    p.keyboard.press('Control+End'); p.wait_for_timeout(500)
    p.keyboard.type('Nhà cung cấp của CS-003: công ty thử nghiệm.', delay=60); p.wait_for_timeout(5000)
    shot(p, '16-nguoi-sua-bo-sung')
    button(p, 'Gửi Phê duyệt').click(); p.wait_for_timeout(1000)
    d_ = p.get_by_role('dialog').locator('visible=true').last
    d_.locator('textarea').fill('Báo cáo thẩm định BMS số VR-2026-015'); d_.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); p.wait_for_timeout(1500)
    sign(p, 'admin', 'Thêm BMS, bổ sung nhà cung cấp'); p.wait_for_timeout(25000)
    w = api.call('GET', f'/online-records/{RID}')['workingVersion']
    check('submitted again', w and w['status'] == 'PENDING_APPROVAL', w)

    b.open(a, PATH, 12000)
    button(a, 'Xem Thay đổi').click(); a.wait_for_timeout(20000); shot(a, '17-nguoi-duyet-xem-lai-thay-doi')
    button(a, 'Phê duyệt Cập nhật').click(); a.wait_for_timeout(1200); shot(a, '18-ky-phe-duyet')
    sign(a, 'approver.test1', 'Đã đối chiếu với báo cáo thẩm định'); a.wait_for_timeout(9000)
    done = api.call('GET', f'/online-records/{RID}')
    check('approved: the new version is the approved one, the first is superseded', done['workingVersion'] is None and done['currentVersion']['versionNo'] >= 2 and any(v['status'] == 'SUPERSEDED' and v['versionNo'] == 1 for v in done['versions']), done['currentVersion'])

    b.open(p, PATH, 12000); p.wait_for_timeout(6000); shot(p, '19-ho-so-sau-phe-duyet')
    p.get_by_role('tab', name=re.compile('Lịch Sử Cập Nhật', re.I)).click(); p.wait_for_timeout(1500); shot(p, '20-lich-su-cap-nhat')
    p.get_by_role('tab', name=re.compile('Thông Tin Chung', re.I)).click(); p.wait_for_timeout(1200); shot(p, '21-thong-tin-chung')
    p.get_by_role('tab', name=re.compile('Nhật Ký Kiểm Toán', re.I)).click(); p.wait_for_timeout(5000); shot(p, '22-nhat-ky-kiem-toan')
    b.open(p, '/documents/online-records', 8000)
    check('the list shows the record', p.get_by_text(STATE['recordNo']).count() >= 1)
    shot(p, '23-danh-sach-ho-so-truc-tuyen')
    actions = [r[0] for r in sql(f"select distinct action_type from audit_logs where entity_id='{RID}'")]
    print('audit actions', sorted(actions))
    check('the Audit Trail has created, opened, submitted, rejected, discarded and approved', all(x in actions for x in ('ONLINE_RECORD_CREATED', 'ONLINE_RECORD_OPENED_FOR_UPDATE', 'ONLINE_RECORD_SUBMITTED', 'ONLINE_RECORD_REJECTED', 'ONLINE_RECORD_DISCARDED', 'ONLINE_RECORD_APPROVED')), actions)
    template = sql(f"select r.file_path, r.status_code from document_revisions r where r.id='{STATE['revisionId']}'")[0]
    check('the Effective document itself is unchanged', template[1] == 'EFFECTIVE', template)

    # a person with no part and no permission
    other = lib31.U('trainee.test1') if False else lib31.U('uat31.s1.pass1')
    code, d, t = lib31.attempt(other, 'GET', f'/online-records/{RID}')
    check('a person with no part and no permission is refused', code == 403, f'{code} {t[:150]}')
    code, d, t = lib31.attempt(other, 'GET', '/online-records')
    check('and sees an empty list', code == 200 and d['pagination']['total'] == 0, f'{code} {t[:150]}')
    code, d, t = lib31.attempt(api, 'PUT', f"/online-records/settings/{STATE['documentId']}", {'mode': 'NONE'})
    check('the setup of an Effective document cannot be changed', code == 409 and 'ONLINE_RECORD_SETTINGS_LOCKED' in t, f'{code} {t[:150]}')
    summary(b)
