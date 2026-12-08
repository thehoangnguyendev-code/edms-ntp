"""Chain step 3c: the updater submits again after the return; the four sign in order; the last signature approves the update."""
from chain_common import *
RID = S['recordId']
api = {u: lib31.U(u) for u in ('user.a.test', 'dco.test1', 'approver.test1', 'admin')}


def stamps_in_view(p, name):
    """Scroll the page to the viewer and the viewer to the approval table, then take the picture."""
    p.get_by_role('tab', name=re.compile('Nội Dung', re.I)).click(); p.wait_for_timeout(4000)
    viewer = p.locator('iframe').last
    viewer.scroll_into_view_if_needed(); p.wait_for_timeout(15000)
    box = viewer.bounding_box()
    p.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    for _ in range(14): p.mouse.wheel(0, 400); p.wait_for_timeout(150)
    p.wait_for_timeout(1500); snap(p, name)


with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    check('the updater sees why it was sent back and may submit again', d['capabilities']['submit'] and 'số hiệu' in (d['workingVersion']['rejectReason'] or ''), d['workingVersion']['rejectReason'])
    snap(p, '21-nguoi-cap-nhat-thay-ly-do-tra-lai')
    button(p, 'Gửi Phê duyệt').click(); p.wait_for_timeout(1000)
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Đã bổ sung số hiệu thiết bị EQMS-001, báo cáo VR-2026-020'); p.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); p.wait_for_timeout(1500)
    sign(p, 'user.a.test', 'Người cập nhật ký ô 1 lần hai'); p.wait_for_timeout(25000)
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    check('submitted again: box 1 signed, the second is next', [s['stepNo'] for s in d['workingVersion']['signatures']] == [1] and d['chain']['nextStepNo'] == 2, d['workingVersion']['signatures'])

    for user, label in (('dco.test1', 'Người ký thứ hai'), ('approver.test1', 'Người ký thứ ba'), ('admin', 'Người ký thứ tư')):
        q = b.login(user); b.open(q, f'/documents/online-records/{RID}', 9000)
        q.wait_for_timeout(5000)
        button(q, 'Ký').click(); q.wait_for_timeout(1200)
        sign(q, user, label); q.wait_for_timeout(9000)
        d = api[user].call('GET', f'/online-records/{RID}')
        print(user, [s['stepNo'] for s in (d['workingVersion'] or d['currentVersion'])['signatures']], d['chain']['nextStepNo'])
    d = api['admin'].call('GET', f'/online-records/{RID}')
    cur = d['currentVersion']
    check('the last signature approved the update: the version is approved with four signatures', d['workingVersion'] is None and cur['status'] == 'APPROVED' and [s['stepNo'] for s in cur['signatures']] == [1, 2, 3, 4], cur['signatures'])
    q.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); q.wait_for_timeout(2500); snap(q, '22-bon-chu-ky-da-ky')
    stamps_in_view(q, '23-tep-co-bon-chu-ky')
    acts = [r[0] for r in sql(f"select distinct action_type from audit_logs where entity_id='{RID}'")]
    check('the Audit Trail has submitted, signed, rejected and approved', all(x in acts for x in ('ONLINE_RECORD_SUBMITTED', 'ONLINE_RECORD_SIGNED', 'ONLINE_RECORD_REJECTED', 'ONLINE_RECORD_APPROVED')), acts)
    sigs = sql(f"select count(*) from electronic_signatures where entity_id='{RID}' and meaning_code in ('ONLINE_RECORD_SIGNED','ONLINE_RECORD_SUBMITTED')")
    print('e-signature rows', sigs)
    summary(b)
