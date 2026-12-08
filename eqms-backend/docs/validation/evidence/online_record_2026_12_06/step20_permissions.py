"""Step 20: view only / update / approve. A temporary Access Profile is not used: the permission is taken from the permission set of the test account in the database and put back at the end.
Checked through the API as the person sees it (capabilities and refusals of the server), then the buttons on screen."""
import json, subprocess, time
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql, attempt

RID = STATE['recordId']
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..', '..'))


def restart_backend():
    # the permissions of a person are cached in memory by the backend: a change made in the database is seen after it starts again
    subprocess.run(['docker', 'compose', 'restart', 'backend'], cwd=ROOT, check=True, capture_output=True)
    for _ in range(90):
        time.sleep(4)
        state = subprocess.run(['docker', 'inspect', '-f', '{{.State.Health.Status}}', 'eqms-backend'], capture_output=True, text=True).stdout.strip()
        if state == 'healthy': return
    raise SystemExit('backend did not start')


api, qa = lib31.U('admin'), lib31.U('approver.test1')
def caps(who): return who.call('GET', f'/online-records/{RID}')['capabilities']
c = caps(api); print('admin', c)
check('admin (named updater, holds update): may open or continue and submit', c['openForUpdate'] or c['edit'], c)
c = caps(qa); print('approver.test1', c)
check('approver.test1 (named approver, holds approve through revision approve): approve shown only while an update waits, never edit/submit', not c['edit'] and not c['submit'] and not c['openForUpdate'], c)
# take update away from admin: the named updater without the permission
perm = sql("select id from permissions where code='documents.online_record.update'")[0][0]
sets = [r[0] for r in sql(f"select permission_set_id from permission_set_items where permission_id='{perm}' and permission_set_id in (select aps.permission_set_id from access_profile_permission_sets aps join user_access_profiles uap on uap.access_profile_id=aps.access_profile_id join app_users u on u.id=uap.user_id where u.username='admin')")]
print('sets', sets)
try:
    for s in sets: sql(f"delete from permission_set_items where permission_set_id='{s}' and permission_id='{perm}'")
    restart_backend()
    api2 = lib31.U('admin')
    c = caps(api2); print('admin without update', c)
    check('without the permission to update: no open, edit, submit, discard of one\'s own', not any(c[k] for k in ('openForUpdate', 'startFromNewTemplate', 'edit', 'submit')), c)
    w = api2.call('GET', f'/online-records/{RID}')['workingVersion']
    if w:
        code, _, t = attempt(api2, 'GET', f"/online-records/versions/{w['id']}/edit-config")
        check('the server refuses the editor too', code == 403, f'{code} {t[:120]}')
        code, _, t = attempt(api2, 'POST', f"/online-records/versions/{w['id']}/submit", {'reason': 'x', 'basis': 'x', 'signatureToken': lib31.sign(api2), 'changeReasons': {}})
        check('and the submission', code == 403, f'{code} {t[:120]}')
    row = api2.call('GET', '/online-records?page=1&limit=10')['data'][0]
    check('the row menu of the list offers no update either', not row['canOpen'] and not row['canContinue'], row)
    with Browser() as b:
        p = b.login('admin')
        b.open(p, f'/documents/online-records/{RID}', 9000)
        hidden = all(button(p, t).count() == 0 for t in ('Mở để Cập nhật', 'Tiếp tục Cập nhật', 'Gửi phê duyệt', 'Cập nhật từ Mẫu mới'))
        check('on screen the update buttons are not there', hidden)
        shot(p, '55-chi-xem-khong-nut-cap-nhat')
        summary(b)
finally:
    for s in sets: sql(f"insert into permission_set_items(id, permission_set_id, permission_id) values (gen_random_uuid(), '{s}', '{perm}') on conflict do nothing")
restart_backend()
print('permission put back', sql(f"select count(*) from permission_set_items where permission_id='{perm}'")[0][0])
