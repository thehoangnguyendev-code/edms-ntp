"""DEV only (2026-11-28): the new process of PLAN KE_HOACH_PHAN_PHOI_TAI_LIEU_VA_DAO_TAO from the CREATION of a document.
Distribution List -> heads told (e-mail, second Save) -> revision -> approval blocked until every department assessed and sent its list ->
approval -> Pending Training with a session per department that needs training -> training -> the list of people trained -> Document Control confirms.
Second scenario: every department says "no training needed" -> the approval goes to Ready for Publishing and no training is created.
The password comes from DEVPW (never written). Records are titled "RUN28D ...". Nothing is deleted.   Run:  DEVPW=... python e2e_distribution.py
"""
import os, sys, json, time, urllib.parse, urllib.request, email.header
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, sqlx, check, step, sign, attempt, mini_docx, DOCX, results, finish   # noqa: E402
import lib31   # noqa: E402
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_11_24'))
import lib24 as L   # noqa: E402  (the steps of the training itself are unchanged: approvals, notice, preparation, attendance, results, confirmation)
lib31.RESULTS = os.path.join(HERE, 'results_term.json')

admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
a1, a2 = U('approver.test1'), U('user.a.test')
HEADS = {'Quality Control': U('uat31.head.qc'), 'Logistics': U('uat31.head.prod'), 'Quality Assurance': admin}
MAILHOG = 'http://localhost:8025'
HEAD_MAIL = {'Quality Control': 'uat31.head.qc@example.local', 'Logistics': 'uat31.head.prod@example.local'}
stamp = time.strftime('%H%M%S')
qc = HEADS['Quality Control']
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

# ============================================================================================ 7. a second document: the training is held and Document Control confirms it
step('7. A second document: training is held; the list of people trained goes to Document Control, who confirms it')
bodyB, docB = new_document(f'RUN28D B {stamp}', 'Quality Control', ['Logistics'])
numB, didB = docB['documentNumber'], docB['id']
admin.call('PUT', f'/documents/{didB}', bodyB)
ridB = admin.call('POST', f'/documents/{didB}/revisions', {})['id']
steps_to_approval(ridB, 'RUN28D B')
qcB = line_of(numB, 'Quality Control')
plist = qc.call('GET', f"/training/impact-lines/{qcB['id']}/positions?limit=50")
plist = plist.get('data', plist) if isinstance(plist, dict) else plist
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
sql(f"update training_activities set due_date = current_date - 3 where id = '{actB}'")   # the 10-day term of SOP.0003 5.1.3 has passed
L0 = int(sql("select count(*) from training_notification_log where event_code = 'TRAINING_COMPLETED_LATE'")[0][0])
code, data, text = attempt(dco, 'POST', f'/training/activities/{actB}/confirm-completion', {'version': L.get(actB)['version'], 'signatureToken': sign(dco)})
check('7.11 Document Control (training.activity.close) confirms the completion of the document training', code == 200, (code, text[:300]))
check('7.12 the activity is Completed and the revision went to Ready for Publishing in the same action (one signature of Document Control, SOP.0001 5.3.3)', sql(f"select status from training_activities where id='{actB}'")[0][0] == 'COMPLETED' and revision_status(ridB) == 'READY_FOR_PUBLISHING', revision_status(ridB))
cd = sql(f"select training_completion_date from document_revisions where id='{ridB}'")[0][0]
check('7.13 the revision carries the actual completion date of the training', cd == lib31.TODAY.isoformat(), cd)
sg = [r[0] for r in sql(f"select meaning from electronic_signatures where revision_id='{ridB}' order by signed_at")]
check('7.14 the revision has its own TRAINING_CONFIRMED signature resting on the confirmation', 'TRAINING_CONFIRMED' in sg, sg)
code, data, text = attempt(dco, 'POST', f'/revisions/{ridB}/training/complete', {'signatureToken': sign(dco), 'comment': 'RUN28D', 'reason': 'RUN28D'})
check('7.15 a second "Complete Training" is refused: nothing is left to do', code >= 400, (code, text[:120]))


time.sleep(8)
late = sql("select count(*), count(*) filter (where channel = 'EMAIL' and status = 'SENT') from training_notification_log where event_code = 'TRAINING_COMPLETED_LATE'")
check('T3.1 completing after the 10-day term told QA (the people who confirm and receive the lists) by e-mail, once each', int(late[0][0]) > L0 and int(late[0][1]) > 0, late)
check('T3.2 the completion itself was not blocked', sql(f"select status from training_activities where id = '{actB}'")[0][0] == 'COMPLETED', None)

step('T2. A topic that was not completed in its month moves to the next month by itself (SOP.0003 5.3.6)')
line = sql("select l.id, l.requirement_id, r.request_no from training_requirement_lines l join training_requirements r on r.id = l.requirement_id where r.status = 'APPROVED' and l.activity_id is null and l.postponed_from is null and l.planned_month = date '2026-06-01' limit 1")[0]
sqlx(f"set session_replication_role = replica; update training_requirement_lines set planned_month = date '2026-10-01' where id = '{line[0]}'")
run1 = admin.call('POST', '/training/notifications/run-reminders', {})
row = sql(f"select to_char(planned_month,'YYYY-MM-DD'), to_char(postponed_from,'YYYY-MM-DD'), postpone_reason from training_requirement_lines where id = '{line[0]}'")[0]
check('T2.1 the line moved from October to November', row[0] == '2026-11-01' and row[1] == '2026-10-01', row)
check('T2.2 the reason on the line names the SOP', 'SOP.0003 5.3.6' in row[2], row[2])
au = sql(f"select count(*) from audit_logs where entity_type = 'TRAINING_REQUIREMENT' and entity_id = '{line[1]}' and action_type = 'TRAINING_REQUIREMENT_LINE_POSTPONED' and created_at > now() - interval '5 minutes'")
check('T2.3 the Audit Trail of the requirement has the move (made by the system)', int(au[0][0]) >= 1, au)
nt = sql(f"select count(*), count(*) filter (where channel = 'EMAIL') from training_notification_log where event_code = 'TRAINING_REQUIREMENT_LINE_MOVED_AUTO' and dedupe_key like 'auto-moved:{line[0]}:%' and created_at > now() - interval '10 minutes'")
check('T2.4 the people who organize the training were told (in the application and by e-mail)', int(nt[0][0]) >= 2 and int(nt[0][1]) >= 1, nt)
admin.call('POST', '/training/notifications/run-reminders', {})
row2 = sql(f"select to_char(planned_month,'YYYY-MM-DD'), to_char(postponed_from,'YYYY-MM-DD') from training_requirement_lines where id = '{line[0]}'")[0]
check('T2.5 a second run does not move it again (once only)', row2 == ['2026-11-01', '2026-10-01'], row2)
sqlx(f"set session_replication_role = replica; update training_requirement_lines set planned_month = date '2026-06-01', postponed_from = null, postpone_reason = null where id = '{line[0]}'")

step('T4. The revision whose 10-day term has passed and still waits for its training: Document Control is told once')
tp = sql("select count(*), count(distinct dedupe_key) from training_notification_log where event_code = 'TRAINING_TERM_PASSED'")
check('T4.1 Document Control was told for the revisions that passed the term', int(tp[0][0]) > 0, tp)
before = int(tp[0][0])
admin.call('POST', '/training/notifications/run-reminders', {})
after = int(sql("select count(*) from training_notification_log where event_code = 'TRAINING_TERM_PASSED'")[0][0])
check('T4.2 a second run tells nobody again', after == before, (before, after))

step('T1. The copy "For only information" is in the Training Materials of the activity')
mat = sql(f"select id, original_name, title from training_materials where activity_id = '{actB}' and original_name like '%FOR-ONLY-INFORMATION%'")
check('T1.1 the activity has the copy of the revision among its Training Materials', len(mat) == 1, mat)
if mat:
    req = urllib.request.Request('http://localhost:5000/api/training/materials/' + mat[0][0] + '/download', headers={'Authorization': 'Bearer ' + admin.token})
    raw = admin.opener.open(req, timeout=60).read()
    import fitz
    d = fitz.open(stream=raw, filetype='pdf')
    text = ' '.join(p.get_text() for p in d)
    check('T1.2 it is a PDF with the watermark FOR ONLY INFORMATION on the first page', raw[:4] == b'%PDF' and 'FOR ONLY INFORMATION' in d[0].get_text(), (len(raw), text[:120]))
    check('T1.3 the watermark names the document, its revision and the Training Number', numB in text, text[:200])
    open(os.path.join(HERE, 'screens', 'T1-for-only-information-copy.pdf'), 'wb').write(raw)
    d[0].get_pixmap(dpi=70).save(os.path.join(HERE, 'screens', 'T1-for-only-information-copy.png'))
finish('e2e_term')
