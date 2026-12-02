"""DEV only (2026-12-02), DEC-TRAINING-2026-12-02-02: until the participants are notified the people of a document training follow the list each department sends, also after the organizer
confirmed the list; the organizer is told. Runs on the activity of e2e_gap_closure.py (state.json): Planned, list confirmed, Quality Control sent a list of 2 after the confirmation while the
training still had 3 people (the case the owner saw). DEVPW from the environment, never written. Two logins (head of Quality Control, admin)."""
import json, os, sys, time
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_11_24'))
from lib31 import U, sql, check, step, sign, attempt, finish   # noqa: E402

S = json.load(open(os.path.join(HERE, 'state.json')))
aid, line = S['activityId'], S['qcLine']
qc = U('uat31.head.qc')
admin = U('admin')
names = lambda: sorted(r[0] for r in sql(f"select full_name from training_participants where activity_id='{aid}'"))
listed = lambda: sorted(r[0] for r in sql(f"select u.full_name from training_required_people p join app_users u on u.id=p.person_user_id where p.distribution_id='{line}'"))
told = lambda: int(sql(f"select count(*) from training_notification_log where object_id='{aid}' and event_code='TRAINING_REQUIRED_LIST_SUBMITTED'")[0][0])
resent = lambda: int(sql(f"select count(*) from training_events where activity_id='{aid}' and event_type='LIST_RESENT'")[0][0])

step('1. The case the owner saw: the list of Quality Control has 2 people, the training 3, the list was confirmed')
st = sql(f"select status, list_prepared_by is not null from training_activities where id='{aid}'")[0]
check('1.1 the activity is Planned and its list is confirmed', st == ['PLANNED', 't'], st)
before = names()
check('1.2 before the change of rule the training still had a person the department took off', len(before) == len(listed()) + 1, (before, listed()))

step('2. The department adds a person and sends its list again (after the confirmation, before Notified)')
onlist = {r[0] for r in sql(f"select person_user_id from training_required_people where distribution_id='{line}'")} | {r[0] for r in sql(f"select person_user_id from training_participants where activity_id='{aid}'")}
elig = qc.call('GET', f"/training/impact-lines/{line}/eligible-people?limit=50")
cand = [p for p in (elig.get('data') or []) if p['id'] not in onlist]
check('2.1 a person of the department who is on neither list exists', bool(cand), len(cand))
extra = cand[0]
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{line}/required-people", {'personIds': [extra['id']], 'reason': 'RUN1202B works in the area this month'})
check('2.2 the department adds that person with a reason', code == 200, (code, t[:200]))
n_told, n_resent = told(), resent()
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{line}/required-people/submit", {'signatureToken': sign(qc)})
check('2.3 the list is sent again with a signature', code == 200, (code, t[:200]))
after = names()
check('2.4 the training follows the list: the person added is on it', extra['fullName'] in after, (extra['fullName'], after))
check('2.5 the training follows the list: the person the department took off before is gone', after == sorted(listed()), (after, listed()))
check('2.6 the Audit Trail of the training says the list was sent again', resent() == n_resent + 1, (n_resent, resent()))
time.sleep(6)
check('2.7 the organizer was told, because the list had been confirmed', told() > n_told, (n_told, told()))

step('3. The department takes the person off again and sends: the training follows again')
code, d, t = attempt(qc, 'DELETE', f"/training/impact-lines/{line}/required-people/{extra['id']}", {'reason': 'RUN1202B not needed after all'})
check('3.1 the department takes the person off', code == 200, (code, t[:200]))
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{line}/required-people/submit", {'signatureToken': sign(qc)})
check('3.2 the list is sent again', code == 200, (code, t[:200]))
final = names()
check('3.3 the training has exactly the people of the list of the department', final == sorted(listed()) and extra['fullName'] not in final, (final, listed()))
check('3.4 the confirmation of the list stays (it is not the lock)', sql(f"select list_prepared_by is not null from training_activities where id='{aid}'")[0][0] == 't')

step('4. The screen data: each person says where they come from')
a = admin.call('GET', f'/training/activities/{aid}/participants?group=all&page=1&limit=50')
rows = a.get('data') or a.get('items') or []
check('4.1 the people of the list carry the department of the list (column Source)', rows and all(r.get('listDepartment') == 'Quality Control' for r in rows), [(r.get('fullName'), r.get('listDepartment')) for r in rows])
lines = admin.call('GET', f'/training/activities/{aid}/impact-lines')
qcrow = [x for x in lines if x['id'] == line][0]
check('4.2 the card of Quality Control counts the same people as the table', qcrow['requiredCount'] == len(rows), (qcrow['requiredCount'], len(rows)))

step('5. The lock is Notified: a department can no longer send a list to a notified training')
locked = sql("""select d.id from training_activities a join document_distribution d on d.document_id = a.document_id and d.revision_id is not distinct from a.revision_id
                 join departments dep on dep.id = d.department_id
                where a.status = 'NOTIFIED' and a.parent_activity_id is null and dep.name = 'Quality Control' limit 1""")
if locked:
    code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{locked[0][0]}/required-people/submit", {'signatureToken': sign(qc)})
    check('5.1 sending the list of a notified training is refused', code >= 400, (code, t[:200]))
else:
    print('   no notified document training of Quality Control on DEV: 5.1 not run')
finish('e2e_lock_notified')
