"""DEV only (2026-11-28): the new process of PLAN KE_HOACH_PHAN_PHOI_TAI_LIEU_VA_DAO_TAO from the CREATION of a document.
Distribution List -> heads told (e-mail, second Save) -> revision -> approval blocked until every department assessed and sent its list ->
approval -> Pending Training with a session per department that needs training -> training -> the list of people trained -> Document Control confirms.
Second scenario: every department says "no training needed" -> the approval goes to Ready for Publishing and no training is created.
The password comes from DEVPW (never written). Records are titled "RUN28D ...". Nothing is deleted.   Run:  DEVPW=... python e2e_distribution.py
"""
import os, sys, json, time, urllib.parse, urllib.request, email.header
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, mini_docx, DOCX, results, finish   # noqa: E402
import lib31   # noqa: E402
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_11_24'))
import lib24 as L   # noqa: E402  (the steps of the training itself are unchanged: approvals, notice, preparation, attendance, results, confirmation)
lib31.RESULTS = os.path.join(HERE, 'results_distribution.json')

admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
a1, a2 = U('approver.test1'), U('user.a.test')
HEADS = {'Quality Control': U('uat31.head.qc'), 'Logistics': U('uat31.head.prod'), 'Quality Assurance': admin}
MAILHOG = 'http://localhost:8025'
HEAD_MAIL = {'Quality Control': 'uat31.head.qc@example.local', 'Logistics': 'uat31.head.prod@example.local'}
stamp = time.strftime('%H%M%S')
DEPT = {r[1]: r[0] for r in sql("select id, name from departments where name in ('Quality Control','Logistics','Quality Assurance','Mechanical and Electrical')")}


def decoded(v):
    return str(email.header.make_header(email.header.decode_header(v)))


def mails_to(addr, needle=''):
    data = json.load(urllib.request.urlopen(f'{MAILHOG}/api/v2/search?kind=to&query={urllib.parse.quote(addr)}&limit=100'))
    return [s for m in data.get('items', []) for s in [decoded((m['Content']['Headers'].get('Subject') or [''])[0])] if needle in s]


def wait_mails(addr, needle, n, timeout=90):
    end = time.time() + timeout
    got = mails_to(addr, needle)
    while len(got) < n and time.time() < end:
        time.sleep(3)
        got = mails_to(addr, needle)
    return got


def quiet(addr, needle, seconds=10):
    time.sleep(seconds)
    return mails_to(addr, needle)


def new_document(name, owner, others):
    body = {'documentName': name, 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': owner, 'author': admin.user['id'], 'language': 'English',
            'description': 'RUN28D ' + name, 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
            'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [DEPT[d] for d in others]}
    return body, admin.call('POST', '/documents', body)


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


def steps_to_approval(rid, text, stop_before_approve=False):
    admin.upload(f'/revisions/{rid}/upload', 'file', 'run28d-sop.docx', mini_docx(text, ('Purpose', 'Scope', 'Procedure step 1', 'Procedure step 2')), DOCX)
    out = []
    for who, st in ((admin, 'submit-review'), (dco, 'review/complete')):
        out.append((st,) + attempt(who, 'POST', f'/revisions/{rid}/{st}', {'signatureToken': sign(who), 'comment': 'RUN28D', 'reason': 'RUN28D'})[:1])
    return out


def approve(rid):
    return attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': sign(qa), 'comment': 'RUN28D', 'reason': 'RUN28D'})


def revision_status(rid):
    return sql(f"select status_code from document_revisions where id='{rid}'")[0][0]


def update_matrix(dept_name, document_id, document_name, position_ids):
    """SOP.0003 5.3.1: the department adds the document to its Training Matrix: new version, row for the document, submitted, reviewed and approved (two further people, each with a signature)."""
    mid = sql(f"select m.id from training_matrices m join departments d on d.id = m.department_id where d.name = '{dept_name}' limit 1")[0][0]
    head = HEADS[dept_name]
    draft = sql(f"select id from training_matrix_versions where matrix_id = '{mid}' and status = 'DRAFT' limit 1")
    if not draft:
        head.call('POST', f'/training/matrices/{mid}/upgrade', {})
        draft = sql(f"select id from training_matrix_versions where matrix_id = '{mid}' and status = 'DRAFT' limit 1")
    vid = draft[0][0]
    v = head.call('GET', f'/training/matrix-versions/{vid}')
    rows = [{'group': r['rowGroup'], 'topicText': r.get('topicText'), 'documentId': r.get('documentId'), 'annualRequired': r['annualRequired'], 'note': r.get('note'), 'positionIds': r['positionIds'],
             'allEmployees': bool(r.get('allEmployees')), 'locked': bool(r.get('locked'))} for r in v['rows']]
    group = v['rows'][0]['rowGroup'] if v['rows'] else 'DEPARTMENT'
    rows.append({'group': group, 'topicText': None, 'documentId': document_id, 'annualRequired': False, 'note': None, 'positionIds': list(position_ids), 'allEmployees': False, 'locked': False})
    code, saved, text = attempt(head, 'PUT', f'/training/matrix-versions/{vid}', {'version': v['version'], 'changeReason': 'RUN28D new document', 'rows': rows})
    out = [('save', code, text[:200])]
    if code != 200:
        return out
    ver = saved['version']
    code, d, text = attempt(head, 'POST', f'/training/matrix-versions/{vid}/submit', {'version': ver, 'signatureToken': sign(head), 'approverUserId': a1.user['id']})
    out.append(('submit', code, text[:200]))
    if code != 200:
        return out
    ver = d.get('version', ver + 1)
    code, d, text = attempt(a1, 'POST', f'/training/matrix-versions/{vid}/review', {'version': ver, 'signatureToken': sign(a1), 'approverUserId': a2.user['id']})
    out.append(('review', code, text[:200]))
    if code != 200:
        return out
    ver = d.get('version', ver + 1)
    code, d, text = attempt(a2, 'POST', f'/training/matrix-versions/{vid}/approve', {'version': ver, 'signatureToken': sign(a2)})
    out.append(('approve', code, text[:200]))
    return out


# ============================================================================================ 1. creation
step('1. A document is created with a Distribution List')
body, doc = new_document(f'RUN28D A {stamp}', 'Quality Control', ['Logistics', 'Quality Assurance'])
number, did = doc['documentNumber'], doc['id']
dist = admin.call('GET', f'/documents/{did}/distribution')
names = sorted(l['departmentName'] for l in dist['lines'])
check('1.1 the Distribution List holds the owner department and the two ticked departments', names == ['Logistics', 'Quality Assurance', 'Quality Control'], names)
check('1.2 the owner department is locked on the list', [l for l in dist['lines'] if l['departmentName'] == 'Quality Control'][0]['locked'], dist['lines'])
check('1.3 saving the document needed no "Required Training" and made no Training Number', not doc.get('trainingNumber') and sql(f"select count(*) from training_activities a join documents d on d.id=a.document_id where d.document_number='{number}'")[0][0] == '0',
      sql(f"select count(*) from training_activities a join documents d on d.id=a.document_id where d.document_number='{number}'"))
check('1.4 the first Save told nobody', not quiet(HEAD_MAIL['Quality Control'], number) and not mails_to(HEAD_MAIL['Logistics'], number), mails_to(HEAD_MAIL['Quality Control'], number))
admin.call('PUT', f'/documents/{did}', body)       # the second Save
for dept, addr in HEAD_MAIL.items():
    got = wait_mails(addr, number, 1)
    check(f'1.5 the second Save e-mailed the head of {dept} once', len(got) == 1 and 'assess' in got[0].lower(), (got, number, len(mails_to(addr))))
admin.call('PUT', f'/documents/{did}', body)
check('1.6 saving again tells nobody twice', all(len(quiet(a, number, 6)) == 1 for a in HEAD_MAIL.values()), [len(mails_to(a, number)) for a in HEAD_MAIL.values()])
check('1.7 still no training activity after the second Save', sql(f"select count(*) from training_activities a join documents d on d.id=a.document_id where d.document_number='{number}'")[0][0] == '0')

# ============================================================================================ 2. revision
step('2. The revision carries the list; the lines of the Document Impact Assessment appear')
rid = admin.call('POST', f'/documents/{did}/revisions', {})['id']
check('2.1 creating the revision e-mails nobody again', all(len(quiet(a, number, 5)) == 1 for a in HEAD_MAIL.values()), [len(mails_to(a, number)) for a in HEAD_MAIL.values()])
rd = admin.call('GET', f'/revisions/{rid}/distribution')
check('2.2 the revision has the three departments', len(rd['lines']) == 3, rd['lines'])
ls = lines(number)
check('2.3 Document Impact Assessment has three lines, all waiting for an assessment', len(ls) == 3 and all(r['impactStatus'] == 'PENDING' for r in ls), [(r['departmentName'], r['impactStatus']) for r in ls])
check('2.4 no Training Number yet (the departments have not said training is needed)', all(not r['trainingNumber'] for r in ls), [r['trainingNumber'] for r in ls])

# ============================================================================================ 3. approval is blocked
step('3. The approval waits until every department assessed')
bad = steps_to_approval(rid, 'RUN28D A')
check('3.1 the file was uploaded and sent for review and reviewed', all(c == 200 for _, c in bad), bad)
code, data, text = approve(rid)
check('3.2 the approval is refused, in words, while departments have not assessed', code >= 400 and 'assess' in text.lower(), (code, text[:300]))
check('3.3 the revision is still waiting for approval', revision_status(rid) in ('PENDING_APPROVAL', 'Pending Approval'), revision_status(rid))
got = wait_mails(HEAD_MAIL['Quality Control'], 'waits for the assessment', 1, 60)
check('3.4 the strong reminder went to the head when the revision reached approval', len(got) >= 1, mails_to(HEAD_MAIL['Quality Control']))

# ============================================================================================ 4. departments assess
step('4. The departments assess')
prod = line_of(number, 'Logistics')
code, data, text = assess(prod['id'], 'NO_TRAINING_IMPACT', 'RUN28D editorial change, nothing for the people of the area', 'Logistics')
check('4.1 Logistics: no training needed, signed', code == 200, (code, text[:300]))
check('4.2 no training was created for it (no number)', not line_of(number, 'Logistics')['trainingNumber'])
qcl = line_of(number, 'Quality Control')
positions = HEADS['Quality Control'].call('GET', f"/training/impact-lines/{qcl['id']}/positions?limit=50")
plist = positions.get('data', positions) if isinstance(positions, dict) else positions
check('4.3 the positions of the department can be listed', len(plist) >= 1, positions)
pos_ids = [p['id'] for p in plist[:2]]
code, data, text = assess(qcl['id'], 'MATRIX_UPDATE_NEEDED', 'RUN28D new step for the analysts', 'Quality Control', pos_ids)
check('4.4 Quality Control: training needed with positions, signed', code == 200, (code, text[:300]))
act = line_of(number, 'Quality Control')
check('4.5 the training activity and its number appear only now', act['trainingNumber'] and act['activityId'], (act['trainingNumber'], act['activityStatus']))
code, data, text = approve(rid)
check('4.6 the approval is still refused: Quality Assurance has not assessed, and QC has not sent its list', code >= 400, (code, text[:200]))
qal = line_of(number, 'Quality Assurance')
code, data, text = assess(qal['id'], 'NO_TRAINING_IMPACT', 'RUN28D no impact for QA', 'Quality Assurance')
check('4.7 Quality Assurance: no training needed', code == 200, (code, text[:300]))
code, data, text = approve(rid)
check('4.8 the approval is still refused until the list of Quality Control is sent', code >= 400 and ('list' in text.lower()), (code, text[:300]))

# ============================================================================================ 5. the list of people
step('5. Quality Control sends the list of people to be trained')
qc = HEADS['Quality Control']
people = qc.call('GET', f"/training/impact-lines/{qcl['id']}/required-people")
check('5.1 the list starts from the people who hold the positions named', people['needsTraining'] and len(people['people']) >= 1, (len(people['people']),))
check('5.2 it is not sent yet', people['submission'] is None and people['pending'], people.get('submission'))
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people/submit", {'signatureToken': ''})
check('5.3 sending without a signature is refused', code >= 400, (code, text[:200]))
outsider = sql("select id from app_users where username='user.a.test'")[0][0]
extra = sql(f"select u.id from app_users u where u.department_id = '{DEPT['Quality Control']}' and u.status = 'Active' and u.id not in (select person_user_id from training_required_people where distribution_id = '{qcl['id']}') limit 1")
extra = extra[0][0] if extra else sql("select id from app_users where username='uat31.head.qc'")[0][0]
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people", {'personIds': [outsider], 'reason': 'RUN28D from another department'})
check('5.4b a person of another department cannot be added to the list', code >= 400, (code, text[:200]))
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people", {'personIds': [extra], 'reason': ''})
check('5.4 adding a person without a reason is refused', code >= 400, (code, text[:200]))
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people", {'personIds': [extra], 'reason': 'RUN28D works in the area this month'})
check('5.5 adding a person with a reason works', code == 200, (code, text[:300]))
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcl['id']}/required-people/submit", {'signatureToken': sign(qc)})
check('5.6 the list is sent with a signature', code == 200, (code, text[:300]))
told = [r[0] for r in sql(f"select u.username from training_notification_log l join app_users u on u.id=l.recipient_user_id where l.event_code='TRAINING_REQUIRED_LIST_SUBMITTED' and l.object_id='{qcl['id']}' and l.channel='EMAIL'")]
check('5.7 Document Control (dco.test1, who may close document training) was told that the list arrived, by e-mail', 'dco.test1' in told, told)

# ============================================================================================ 6. approval
step('6. The approval completes')
code, data, text = approve(rid)
check('6.1 the approval is accepted now', code == 200, (code, text[:300]))
st = revision_status(rid)
check('6.2 the revision goes to Pending Training', st in ('PENDING_TRAINING', 'Pending Training'), st)
a = admin.call('GET', f"/training/activities/{act['activityId']}")
sess = [s for s in a['sessions'] if s['status'] != 'CANCELLED']
counts = [int(r[0]) for r in sql(f"select count(*) from training_participants where activity_id='{act['activityId']}' group by session_id")]
check('6.3 the training has one session for Quality Control (the only department that needs training) with the people of its list', len(sess) == 1 and counts and counts[0] >= len(people['people']), (len(sess), counts, len(people['people'])))
json.dump({'number': number, 'documentId': did, 'revisionId': rid, 'activityId': act['activityId'], 'qcLine': qcl['id']}, open(os.path.join(HERE, 'state_d.json'), 'w'))

# ============================================================================================ 7. a second document: the training is held and Document Control confirms it
step('7. A second document: training is held; the list of people trained goes to Document Control, who confirms it')
bodyB, docB = new_document(f'RUN28D B {stamp}', 'Quality Control', ['Logistics'])
numB, didB = docB['documentNumber'], docB['id']
admin.call('PUT', f'/documents/{didB}', bodyB)
ridB = admin.call('POST', f'/documents/{didB}/revisions', {})['id']
steps_to_approval(ridB, 'RUN28D B')
qcB = line_of(numB, 'Quality Control')
code, data, text = assess(qcB['id'], 'MATRIX_UPDATE_NEEDED', 'RUN28D new duty for the analysts', 'Quality Control', [p['id'] for p in plist[:2]])
check('7.1 Quality Control: training needed, matrix to be updated', code == 200, (code, text[:300]))
check('7.1b the row of the line says the matrix update is pending', line_of(numB, 'Quality Control')['impactStatus'] == 'MATRIX_UPDATE_PENDING', line_of(numB, 'Quality Control')['impactStatus'])
mx = update_matrix('Quality Control', didB, docB['documentName'], [p['id'] for p in plist[:2]])
check('7.1c Quality Control updates its Training Matrix (save, submit, review, approve)', all(c == 200 for _, c, _ in mx) and len(mx) == 4, mx)
check('7.1d the line is Done once the matrix has the document', line_of(numB, 'Quality Control')['impactStatus'] == 'DONE', line_of(numB, 'Quality Control')['impactStatus'])
code, data, text = assess(line_of(numB, 'Logistics')['id'], 'NO_TRAINING_IMPACT', 'RUN28D nothing for Logistics', 'Logistics')
check('7.2 Logistics: no training needed', code == 200, (code, text[:300]))
code, data, text = attempt(qc, 'POST', f"/training/impact-lines/{qcB['id']}/required-people/submit", {'signatureToken': sign(qc)})
check('7.3 Quality Control sends its list', code == 200, (code, text[:300]))
code, data, text = approve(ridB)
check('7.4 the approval completes', code == 200 and revision_status(ridB) == 'PENDING_TRAINING', (code, text[:200], revision_status(ridB)))
actB = line_of(numB, 'Quality Control')['activityId']
aB = admin.call('GET', f'/training/activities/{actB}')
sid = [x['id'] for x in aB['sessions'] if x['status'] != 'CANCELLED'][0]
L.admin = qc      # the head of the organizing department (Quality Control) plans and runs its own training (SOP.0003 5.3.6); Quality Assurance is not in its scope
code, data, text = attempt(qc, 'PUT', f'/training/sessions/{sid}', {'externalTrainerName': 'RUN28D Trainer', 'scheduledOn': lib31.TODAY.isoformat(), 'venue': 'RUN28D room', 'locationType': 'ONSITE', 'reason': 'RUN28D'})
check('7.5 the organizer plans the session (date, room, trainer)', code == 200, (code, text[:300]))
L.link(actB, 'RUN28D slides', sid)
L.choose_test(actB, sid)
L.confirm_list(actB)
L.approvals(actB)
n = attempt(qc, 'POST', f'/training/activities/{actB}/notify', {'version': L.get(actB)['version'], 'signatureToken': sign(qc)})
check('7.6 the participants are notified once the content is approved', n[0] == 200, n[2][:300])
L.prepare(actB)
code, data, text = L.start(actB)
check('7.7 the training starts', code == 200, (code, text[:300]))
held = L.hold(sid)
check('7.8 the session is held', held[0] == 200, held[2][:200])
parts = [p for p in L.get(actB)['participants'] if p.get('sessionId') == sid]
for p in parts:
    a_ = L.attend(p['id'])
    sc = L.score(p['id'], 9)
check('7.9 attendance and results recorded for every person on the list', all(L.attend(p['id'])[0] in (200, 409) for p in parts), len(parts))
f = L.finish_training(actB)
check('7.10 the trainer sends the attendance list and finishes the training (the list of people trained)', f[0] == 200, f[2][:300])
capsB = dco.call('GET', f'/training/activities/{actB}')['capabilities']
check('7.10b the activity offers Document Control the action Confirm Completion (what the screen shows)', capsB.get('confirmCompletion') is True, capsB.get('confirmCompletion'))
tomorrow = (lib31.TODAY + __import__('datetime').timedelta(days=1)).isoformat()
yday = (lib31.TODAY - __import__('datetime').timedelta(days=1)).isoformat()
c1 = attempt(dco, 'POST', f'/training/activities/{actB}/confirm-completion', {'version': L.get(actB)['version'], 'signatureToken': sign(dco), 'completionDate': tomorrow})
check('7.10c a completion date in the future is refused', c1[0] >= 400, c1[0])
c2 = attempt(dco, 'POST', f'/training/activities/{actB}/confirm-completion', {'version': L.get(actB)['version'], 'signatureToken': sign(dco), 'completionDate': yday})
check('7.10d a completion date before the approval of the document is refused', c2[0] >= 400, c2[0])
if os.environ.get('SHOT_CONFIRM'):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='msedge', headless=True)
        pg = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page()
        pg.set_default_timeout(25000)
        pg.goto('http://localhost:3000/login', wait_until='domcontentloaded')
        pg.fill('input[name=username]', 'dco.test1'); pg.fill('input[name=password]', os.environ['DEVPW']); pg.get_by_role('button', name='Sign In').click(); pg.wait_for_timeout(6000)
        pg.goto(f'http://localhost:3000/training-management/activities/{actB}/confirm', wait_until='domcontentloaded'); pg.wait_for_timeout(6000)
        try:
            pg.get_by_role('button', name='Confirm Completion').first.click(timeout=10000); pg.wait_for_timeout(1500)
        except Exception as e:
            print('confirm button not found:', str(e)[:80], [t.strip() for t in pg.locator('button').all_inner_texts() if t.strip()][-14:])
        pg.screenshot(path=os.path.join(HERE, 'screens', 'E07-confirm-completion-dialog.png'))
        br.close()
code, data, text = attempt(dco, 'POST', f'/training/activities/{actB}/confirm-completion', {'version': L.get(actB)['version'], 'signatureToken': sign(dco)})
check('7.11 Document Control (training.activity.close) confirms the completion of the document training', code == 200, (code, text[:300]))
check('7.12 the activity is Completed and the revision went to Ready for Publishing in the same action (one signature of Document Control, SOP.0001 5.3.3)', sql(f"select status from training_activities where id='{actB}'")[0][0] == 'COMPLETED' and revision_status(ridB) == 'READY_FOR_PUBLISHING', revision_status(ridB))
cd = sql(f"select training_completion_date from document_revisions where id='{ridB}'")[0][0]
check('7.13 the revision carries the actual completion date of the training', cd == lib31.TODAY.isoformat(), cd)
sg = [r[0] for r in sql(f"select meaning from electronic_signatures where revision_id='{ridB}' order by signed_at")]
check('7.14 the revision has its own TRAINING_CONFIRMED signature resting on the confirmation', 'TRAINING_CONFIRMED' in sg, sg)
code, data, text = attempt(dco, 'POST', f'/revisions/{ridB}/training/complete', {'signatureToken': sign(dco), 'comment': 'RUN28D', 'reason': 'RUN28D'})
check('7.15 a second "Complete Training" is refused: nothing is left to do', code >= 400, (code, text[:120]))

# ============================================================================================ 8. every department says no training
step('8. Every department says no training is needed')
bodyC, docC = new_document(f'RUN28D C {stamp}', 'Quality Control', ['Logistics'])
numC, didC = docC['documentNumber'], docC['id']
admin.call('PUT', f'/documents/{didC}', bodyC)
ridC = admin.call('POST', f'/documents/{didC}/revisions', {})['id']
steps_to_approval(ridC, 'RUN28D C')
for dept in ('Logistics', 'Quality Control'):
    code, data, text = assess(line_of(numC, dept)['id'], 'NO_TRAINING_IMPACT', 'RUN28D editorial', dept)
    check(f'8.1 {dept}: no training needed', code == 200, (code, text[:200]))
code, data, text = approve(ridC)
check('8.2 the approval completes and the revision goes straight to Ready for Publishing', code == 200 and revision_status(ridC) == 'READY_FOR_PUBLISHING', (code, text[:200], revision_status(ridC)))
check('8.3 no training activity and no Training Number were made', sql(f"select count(*) from training_activities a join documents d on d.id=a.document_id where d.document_number='{numC}' and a.status <> 'CANCELLED'")[0][0] == '0', numC)
check('8.4 the revision does not require training (derived)', sql(f"select requires_training from document_revisions where id='{ridC}'")[0][0] == 'f', sql(f"select requires_training from document_revisions where id='{ridC}'"))

# ============================================================================================ 9. the distribution list after the approval
step('9. After the approval a department can only be added, with a reason')
code, data, text = attempt(admin, 'PUT', f'/revisions/{rid}/distribution', {'departmentIds': [DEPT['Quality Control']], 'reason': 'RUN28D try to take departments off'})
check('9.1 taking departments off after the approval is refused', code >= 400, (code, text[:200]))
code, data, text = attempt(admin, 'PUT', f'/revisions/{rid}/distribution', {'departmentIds': [DEPT[d] for d in ('Quality Control', 'Logistics', 'Quality Assurance', 'Mechanical and Electrical')], 'reason': ''})
check('9.2 adding a department without a reason is refused', code >= 400, (code, text[:200]))
code, data, text = attempt(admin, 'PUT', f'/revisions/{rid}/distribution', {'departmentIds': [DEPT[d] for d in ('Quality Control', 'Logistics', 'Quality Assurance', 'Mechanical and Electrical')], 'reason': 'RUN28D Warehouse also stores the area'})
check('9.3 adding a department with a reason works', code == 200, (code, text[:200]))
wl = line_of(number, 'Mechanical and Electrical')
check('9.4 the new department has a line waiting for its assessment', wl['impactStatus'] == 'PENDING', wl['impactStatus'])
json.dump({'number': number, 'documentId': did, 'revisionId': rid, 'activityId': act['activityId'], 'qcLine': qcl['id'], 'numberB': numB, 'revisionB': ridB, 'activityB': actB}, open(os.path.join(HERE, 'state_d.json'), 'w'))
finish('e2e_distribution_part1')
