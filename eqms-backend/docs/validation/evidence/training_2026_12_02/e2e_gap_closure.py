"""DEV only (2026-12-02): closes the points the owner ticked on 2026-12-02 (see DECISION_LOG DEC-TRAINING-2026-12-02-01):
  M2   the Document Control Officer chooses the number of days of the training (default of Training Properties otherwise);
  5.2  a department sends its list again: before the list of the activity is confirmed the session follows it; after, nothing changes and the organizer is told;
  5.3  the notice of a line opens the screen of that line (checked in the stored link of the notice).
The password comes from DEVPW (never written). Records are titled "RUN1202 ...". Nothing is deleted.   Run:  DEVPW=... python e2e_gap_closure.py
"""
import os, sys, json, time, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, mini_docx, DOCX, finish   # noqa: E402
import lib31   # noqa: E402
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_11_24'))
import lib24 as L   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_gap_closure.json')

admin, dco, qa, usera = U('admin'), U('dco.test1'), U('approver.test1'), U('user.a.test')
qc = U('uat31.head.qc'); prod = U('uat31.head.prod')
HEADS = {'Quality Control': qc, 'Logistics': prod, 'Quality Assurance': admin}
stamp = time.strftime('%H%M%S')
DEPT = {r[1]: r[0] for r in sql("select id, name from departments where name in ('Quality Control','Logistics','Quality Assurance')")}


def lines(number):
    out = []
    for dept_id in DEPT.values():
        out += admin.call('GET', f'/training/document-impact-assessments?limit=50&search={number}&departmentId={dept_id}')['data']
    return out


def line_of(number, dept):
    return [r for r in lines(number) if r['departmentName'] == dept][0]


def assess(line_id, outcome, reason, dept, positions=()):
    h = HEADS[dept]
    return attempt(h, 'POST', f'/training/impact-lines/{line_id}/assessment', {'outcome': outcome, 'reason': reason, 'positionIds': list(positions), 'signatureToken': sign(h)})


def approve(rid):
    return attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': sign(qa), 'comment': 'RUN1202', 'reason': 'RUN1202'})


def status_of(rid):
    return sql(f"select status_code from document_revisions where id='{rid}'")[0][0]


step('1. A document with three departments; the revision reaches approval')
body = {'documentName': f'RUN1202 gap closure {stamp}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Control', 'author': admin.user['id'], 'language': 'English',
        'description': 'RUN1202', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': [],
        'distributionDepartmentIds': [DEPT['Logistics'], DEPT['Quality Assurance']]}
doc = admin.call('POST', '/documents', body)
number, did = doc['documentNumber'], doc['id']
admin.call('PUT', f'/documents/{did}', body)
# M2 on a document that has no revision yet: the days are carried by the document and go to its revision
before = admin.call('GET', f'/documents/{did}/distribution')
default_days = before['trainingDaysDefault']
check('1.1 the list of a new document shows the default days and that none was chosen', before['trainingDays'] == default_days and before['trainingDaysOverride'] is None, (before.get('trainingDays'), before.get('trainingDaysOverride')))
code, d, t = attempt(admin, 'PUT', f'/documents/{did}/distribution/training-days', {'days': 14})
check('1.2 the days chosen on the draft are saved (14)', code == 200 and d['trainingDays'] == 14 and d['trainingDaysOverride'] == 14, (code, t[:200]))
rid = admin.call('POST', f'/documents/{did}/revisions', {})['id']
rd = admin.call('GET', f'/revisions/{rid}/distribution')
check('1.3 the revision took the 14 days of the document', rd['trainingDays'] == 14 and rd['trainingDaysOverride'] == 14, (rd['trainingDays'], rd['trainingDaysOverride']))
check('1.4 the document no longer carries them (taken once)', sql(f"select coalesce(training_days_override::text,'none') from documents where id='{did}'")[0][0] == 'none')
admin.upload(f'/revisions/{rid}/upload', 'file', 'run1202.docx', mini_docx('RUN1202', ('Purpose', 'Scope', 'Procedure step 1', 'Procedure step 2')), DOCX)
for who, st in ((admin, 'submit-review'), (dco, 'review/complete')):
    attempt(who, 'POST', f'/revisions/{rid}/{st}', {'signatureToken': sign(who), 'comment': 'RUN1202', 'reason': 'RUN1202'})

step('2. M2: the days chosen by Document Control')
code, d, t = attempt(admin, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 0})
check('2.1 0 days is refused', code >= 400, (code, t[:150]))
code, d, t = attempt(admin, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 400})
check('2.2 400 days is refused (the limit is 365)', code >= 400, (code, t[:150]))
code, d, t = attempt(prod, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 5})
check('2.3 a person without the permission to manage the Distribution List (a head of Logistics) cannot change the days', code in (401, 403), (code, t[:150]))
code, d, t = attempt(dco, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 20})
check('2.4 Document Control (dco.test1) sets 20 days', code == 200 and d['trainingDays'] == 20 and d['canEditTrainingDays'] is True, (code, t[:200]))

step('3. The departments assess; the training activity follows the days')
assess(line_of(number, 'Logistics')['id'], 'NO_TRAINING_IMPACT', 'RUN1202 nothing for Logistics', 'Logistics')
assess(line_of(number, 'Quality Assurance')['id'], 'NO_TRAINING_IMPACT', 'RUN1202 nothing for QA', 'Quality Assurance')
qcl = line_of(number, 'Quality Control')
pos = qc.call('GET', f"/training/impact-lines/{qcl['id']}/positions?limit=50")
plist = pos.get('data', pos) if isinstance(pos, dict) else pos
code, d, t = assess(qcl['id'], 'MATRIX_UPDATE_NEEDED', 'RUN1202 new step for the analysts', 'Quality Control', [p['id'] for p in plist[:2]])
check('3.1 Quality Control: training needed', code == 200, (code, t[:200]))
act = line_of(number, 'Quality Control')
aid = act['activityId']
period = sql(f"select training_period_days from training_activities where id='{aid}'")[0][0]
check('3.2 the activity made by the assessment has the 20 days chosen, not the default', period == '20', (period, default_days))
check('3.3 the revision says 20 days', sql(f"select training_period_days from document_revisions where id='{rid}'")[0][0] == '20')
code, d, t = attempt(dco, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 12})
check('3.4 Document Control changes it to 12 while the training has not opened: the activity follows', code == 200 and sql(f"select training_period_days from training_activities where id='{aid}'")[0][0] == '12', (code, t[:150]))
audit = sql(f"select count(*) from audit_logs where action_type='DISTRIBUTION_LIST_CHANGED' and entity_id='{did}' and comment like '%Number of days of the training%'")[0][0]
check('3.5 each change of the days is in the Audit Trail', int(audit) >= 3, audit)

step('4. The list of people is sent; the approval completes; the activity opens with the 12 days')
people = qc.call('GET', f"/training/impact-lines/{qcl['id']}/required-people")
n0 = len(people['people'])
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people/submit", {'signatureToken': sign(qc)})
check('4.1 the list is sent with a signature', code == 200, (code, t[:200]))
code, d, t = approve(rid)
check('4.2 the approval completes and the revision is in Pending Training', code == 200 and status_of(rid) == 'PENDING_TRAINING', (code, t[:200], status_of(rid)))
a = admin.call('GET', f'/training/activities/{aid}')
approved_on = sql(f"select approved_on, due_date, status from training_activities where id='{aid}'")[0]
check('4.3 the activity is Planned and its due date is the approval day + 12', approved_on[2] == 'PLANNED' and (datetime.date.fromisoformat(approved_on[1]) - datetime.date.fromisoformat(approved_on[0])).days == 12, approved_on)
sess = [s for s in a['sessions'] if s['status'] != 'CANCELLED']
cnt = lambda: int(sql(f"select count(*) from training_participants where activity_id='{aid}'")[0][0])
check('4.4 one session with the people of the list', len(sess) == 1 and cnt() == n0, (len(sess), cnt(), n0))
code, d, t = attempt(dco, 'PUT', f'/revisions/{rid}/distribution/training-days', {'days': 30})
check('4.5 after the approval (Pending Training) Document Control can still change the days while the training has not begun, and the activity follows', code == 200 and sql(f"select training_period_days from training_activities where id='{aid}'")[0][0] == '30', (code, t[:150]))

step('5. 5.2: the department sends its list again before the list of the activity is confirmed')
names = lambda: sorted(r[0] for r in sql(f"select full_name from training_participants where activity_id='{aid}'"))
before_names = names()
victim = people['people'][0]
code, d, t = attempt(qc, 'DELETE', f"/training/impact-lines/{qcl['id']}/required-people/{victim['personId']}", {'reason': 'RUN1202 left the area'})
check('5.1 the department takes one person off its list', code == 200, (code, t[:200]))
onlist = {r[0] for r in sql(f"select person_user_id from training_required_people where distribution_id = '{qcl['id']}'")} | {r[0] for r in sql(f"select person_user_id from training_participants where activity_id='{aid}'")}
elig = qc.call('GET', f"/training/impact-lines/{qcl['id']}/eligible-people?limit=50")
cand = [p for p in (elig.get('data') or []) if p['id'] not in onlist]
extra = [(cand[0]['id'], cand[0]['fullName'])] if cand else []
check('5.2 a person of the department who is not on the list exists to be added', bool(extra), extra)
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people", {'personIds': [extra[0][0]], 'reason': 'RUN1202 works in the area this month'})
check('5.3 the department adds that person with a reason', code == 200, (code, t[:200]))
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people/submit", {'signatureToken': sign(qc)})
check('5.4 the changed list is sent again with a signature', code == 200, (code, t[:200]))
after = names()
check('5.5 the session follows the new list: the person added is on it', extra[0][1] in after, (extra[0][1], after))
check('5.6 the session follows the new list: the person taken off is gone', victim['fullName'] not in after and victim['fullName'] in before_names, (victim['fullName'], after))
check('5.7 nobody else changed (the count is the same as before)', len(after) == len(before_names), (len(before_names), len(after)))
check('5.8 the Audit Trail of the training says the list was sent again', int(sql(f"select count(*) from training_events where activity_id='{aid}' and event_type='LIST_RESENT'")[0][0]) >= 1,
      sql(f"select event_type from training_events where activity_id='{aid}' order by occurred_at desc limit 5"))

step('6. 5.2: the list of the activity is confirmed; a later change is reported, not applied')
L.admin = qc
cl = attempt(qc, 'POST', f'/training/activities/{aid}/confirm-list', {'signatureToken': sign(qc), 'reason': 'RUN1202 list prepared'})
print('   confirm-list', cl[0], cl[2][:150])
confirmed = sql(f"select list_prepared_by is not null from training_activities where id='{aid}'")[0][0]
check('6.1 the list of the activity is confirmed', confirmed == 't', confirmed)
snapshot = names()
removed = attempt(qc, 'DELETE', f"/training/impact-lines/{qcl['id']}/required-people/{extra[0][0]}", {'reason': 'RUN1202 not needed after all'})
check('6.2 the department takes the added person off again', removed[0] == 200, (removed[0], removed[2][:200]))
code, d, t = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people/submit", {'signatureToken': sign(qc)})
check('6.3 the changed list is sent again', code == 200, (code, t[:200]))
check('6.4 the people of the activity did NOT change (the list was confirmed)', names() == snapshot, (snapshot, names()))
check('6.5 the Audit Trail of the training keeps the fact', int(sql(f"select count(*) from training_events where activity_id='{aid}' and event_type='LIST_SENT_AFTER_CONFIRMATION'")[0][0]) >= 1)
creator = sql(f"select created_by from training_activities where id='{aid}'")[0][0]
time.sleep(6)
log = sql(f"select l.channel, l.object_type, u.username from training_notification_log l join app_users u on u.id=l.recipient_user_id where l.object_id='{aid}' and l.event_code='TRAINING_REQUIRED_LIST_SUBMITTED' order by l.created_at desc limit 5")
check('6.6 the organizer of the activity was told', len(log) >= 1, log)

step('7. 5.3: the notice of a line opens the screen of that line')
rows = sql(f"select object_type, object_id from training_notification_log where event_code='TRAINING_REQUIRED_LIST_SUBMITTED' and object_id='{qcl['id']}' order by created_at desc limit 3")
check('7.1 the notice of the list sent to Document Control carries the line (object type of a line)', any(r[0] == 'TRAINING_DOCUMENT_IMPACT_LINE' for r in rows), rows)
links = [r[0] for r in sql(f"select action_url from user_notifications where action_url like '%document-impact-assessment%' and action_url like '%{qcl['id']}%' order by created_at desc limit 3")]
print('   links', links)
check('7.2 the link in the inbox of a person told is the screen of the line', any(l.rstrip('/').endswith('document-impact-assessment/' + qcl['id']) for l in links), links)
json.dump({'number': number, 'documentId': did, 'revisionId': rid, 'activityId': aid, 'qcLine': qcl['id'], 'department': 'Quality Control'}, open(os.path.join(HERE, 'state.json'), 'w'))
finish('e2e_gap_closure')
