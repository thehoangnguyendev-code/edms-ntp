"""DEV only (2026-11-28): the e-mails that tell a department that a document waits for the assessment of its impact on the training matrix (DEC-TRAINING-2026-11-28-01), the list and
filter of Document Impact Assessment (-02) and the order of the menu. The password comes from DEVPW (never written). It does not import the UAT flows of 2026-10-31, because those set the
heads of the departments; it only uses the clients, the checks and the SQL helper. Records are titled "RUN28 ...". Nothing is deleted.

Run:  DEVPW=... python e2e_impact_notices.py
"""
import os, sys, json, time, urllib.parse, urllib.request, email.header
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, mini_docx, DOCX, results   # noqa: E402

SHOTS = os.path.join(HERE, 'screens')
os.makedirs(SHOTS, exist_ok=True)
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
HEAD = {'Quality Control': 'uat31.head.qc@example.local', 'Production': 'uat31.head.prod@example.local'}
MAILHOG = 'http://localhost:8025'


def decoded(value):
    return str(email.header.make_header(email.header.decode_header(value)))


def mails_to(addr, needle=''):
    q = urllib.parse.quote(addr)
    data = json.load(urllib.request.urlopen(f'{MAILHOG}/api/v2/search?kind=to&query={q}&limit=100'))
    out = []
    for m in data.get('items', []):
        subject = decoded((m['Content']['Headers'].get('Subject') or [''])[0])
        if needle in subject:
            out.append(subject)
    return out


def wait_mails(addr, needle, n, timeout=90):
    """The e-mail goes through the outbox, so it arrives a little later."""
    end = time.time() + timeout
    got = mails_to(addr, needle)
    while len(got) < n and time.time() < end:
        time.sleep(3)
        got = mails_to(addr, needle)
    return got


def quiet(addr, needle, seconds=12):
    """Nothing arrives: waits a little and counts."""
    time.sleep(seconds)
    return mails_to(addr, needle)


def new_document(name, dept):
    body = {'documentName': name, 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': dept, 'author': admin.user['id'], 'language': 'English',
            'requiresTraining': True, 'trainingPeriodDays': 14, 'description': 'RUN28 ' + name, 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']],
            'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []}
    return body, admin.call('POST', '/documents', body)


def activity_of(number):
    rows = [r for r in admin.call('GET', '/training/activities?limit=20&search=' + number)['data'] if r.get('documentNumber') == number]
    return rows[0] if rows else None


def log_rows(activity_id, event):
    return sql(f"select channel, status from training_notification_log where event_code='{event}' and dedupe_key like '%{activity_id}%' order by channel")


def approve(rid, text):
    admin.upload(f'/revisions/{rid}/upload', 'file', 'run28-sop.docx', mini_docx(text, ('Purpose', 'Scope', 'Procedure step 1', 'Procedure step 2')), DOCX)
    bad = []
    for who, st in ((admin, 'submit-review'), (dco, 'review/complete'), (qa, 'approve/complete')):
        code, data, t = attempt(who, 'POST', f'/revisions/{rid}/{st}', {'signatureToken': sign(who), 'comment': 'RUN28', 'reason': 'RUN28'})
        if code != 200:
            bad.append((st, code, t))
    return bad


stamp = time.strftime('%H%M%S')
head_qc = HEAD['Quality Control']

# ------------------------------------------------------------------------------------------------ A. a document of Quality Control, saved twice, then a revision, then approved
step('A. The second Save tells the Department Head, once')
body, doc = new_document(f'RUN28 A {stamp}', 'Quality Control')
number = doc['documentNumber']
act = activity_of(number)
check('A1 the first Save issued the training line for the department that owns the document', act and act['status'] == 'RESERVED' and act.get('kindReason') in ('NEW_SOP', None), act and (act['status'], act.get('kindReason')))
aid = act['id']
check('A2 the first Save told nobody', not quiet(head_qc, number, 10) and not log_rows(aid, 'TRAINING_IMPACT_ASSESSMENT_REQUIRED'), mails_to(head_qc, number))
admin.call('PUT', f"/documents/{doc['id']}", body)          # a Save with nothing changed is the second Save
got = wait_mails(head_qc, number, 1)
check('A3 the Save after the first one e-mailed the Department Head of Quality Control', len(got) == 1 and 'assess the impact' in got[0], got)
rows = log_rows(aid, 'TRAINING_IMPACT_ASSESSMENT_REQUIRED')
check('A4 e-mail only: the e-mail is sent, the in-app notice is skipped', ('EMAIL', 'SENT') in [tuple(r) for r in rows] and all(r[1] != 'SENT' for r in rows if r[0] == 'IN_APP'), rows)
body['description'] = 'RUN28 changed'
admin.call('PUT', f"/documents/{doc['id']}", body)
admin.call('PUT', f"/documents/{doc['id']}", body)
check('A5 saving again sends nothing more', len(quiet(head_qc, number)) == 1, mails_to(head_qc, number))
rid = admin.call('POST', f"/documents/{doc['id']}/revisions", {})['id']
check('A6 creating the revision sends nothing more (it was told already)', len(quiet(head_qc, number)) == 1, mails_to(head_qc, number))

step('A. The approved revision that is still not assessed gets one stronger reminder')
bad = approve(rid, 'RUN28 A')
check('A7 the revision is approved', not bad, bad)
got = wait_mails(head_qc, 'is approved but its impact is not assessed', 1)
mine = [s for s in got if number in s]
check('A8 the Department Head got the stronger reminder, once', len(mine) == 1, got)
check('A9 the training opened (Planned) and the notice is blocked until the department assesses', activity_of(number)['status'] == 'PLANNED', activity_of(number)['status'])

# ------------------------------------------------------------------------------------------------ B. a draft never saved again: told at the creation of the revision
step('B. No second Save: the revision tells the department')
bodyB, docB = new_document(f'RUN28 B {stamp}', 'Quality Control')
numB = docB['documentNumber']
check('B1 nothing before the revision', not quiet(head_qc, numB, 10), mails_to(head_qc, numB))
ridB = admin.call('POST', f"/documents/{docB['id']}/revisions", {})['id']
got = wait_mails(head_qc, numB, 1)
check('B2 the creation of the revision told the department, once', len(got) == 1, got)

# ------------------------------------------------------------------------------------------------ C. the owner names related departments
step('C. A department named as related is told')
bodyC, docC = new_document(f'RUN28 C {stamp}', 'Quality Assurance')
numC = docC['documentNumber']
actC = activity_of(numC)
ids = {r[1]: r[0] for r in sql("select id, name from departments where name in ('Quality Control','Production')")}
check('C1 nothing for the related departments before they are named', not mails_to(HEAD['Production'], numC))
ctx = admin.call('GET', f"/training/activities/{actC['id']}/impact-assessment")
body_assess = {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN28 editorial', 'positionIds': [], 'signatureToken': sign(admin), 'relatedDepartmentIds': [ids['Quality Control'], ids['Production']]}
code, data, text = attempt(admin, 'POST', f"/training/activities/{actC['id']}/impact-assessment", body_assess)
check('C2 the owner assessed and named two related departments', code == 200, (code, text))
for name, addr in HEAD.items():
    got = wait_mails(addr, numC, 1)
    check(f'C3 the head of {name} was told that the document waits for the department', len(got) == 1 and 'assess the impact' in got[0], got)
body_assess['signatureToken'] = sign(admin)
attempt(admin, 'POST', f"/training/activities/{actC['id']}/impact-assessment", body_assess)
check('C4 naming the same departments again tells nobody twice', all(len(quiet(a, numC, 6)) == 1 for a in HEAD.values()), [len(mails_to(a, numC)) for a in HEAD.values()])

# ------------------------------------------------------------------------------------------------ D. the list and its filter
step('D. The list: Action Needed, the order, the filter')
qc_id = ids['Quality Control']
page = admin.call('GET', f'/training/document-impact-assessments?departmentId={qc_id}&limit=100')
data = page['data']
check('D1 every line says what is left to do (a machine value)', data and all(r.get('nextAction') in ('ASSESS', 'UPDATE_MATRIX', 'AWAITING_ASSESSMENT', 'DEVIATION', 'NONE') for r in data), set(r.get('nextAction') for r in data))
rank = {'ASSESS': 0, 'UPDATE_MATRIX': 0, 'AWAITING_ASSESSMENT': 0, 'DEVIATION': 1, 'NONE': 2}
order = [rank[r['nextAction']] for r in data]
check('D2 what the department can act on comes first, then the deviations, then what is done', order == sorted(order), order[:40])
assessable = admin.call('GET', f'/training/document-impact-assessments?departmentId={qc_id}&needs=ASSESSABLE&limit=100')['data']
check('D3 needs=ASSESSABLE lists only lines that can still be acted on', assessable and all(r['nextAction'] in ('ASSESS', 'UPDATE_MATRIX', 'AWAITING_ASSESSMENT') for r in assessable), set(r['nextAction'] for r in assessable))
deviation = admin.call('GET', f'/training/document-impact-assessments?departmentId={qc_id}&needs=DEVIATION&limit=100')['data']
check('D4 needs=DEVIATION lists only deviations', all(r['nextAction'] == 'DEVIATION' for r in deviation), set(r['nextAction'] for r in deviation))
code, payload, text = attempt(admin, 'GET', f'/training/document-impact-assessments?departmentId={qc_id}&needs=ANYTHING')
check('D5 an unknown value of the filter is refused', code >= 400, code)
mine = [r for r in assessable if r.get('documentNumber') == number]
check('D6 the approved document of step A (Planned, not assessed) is in the list for its department', mine and mine[0]['impactStatus'] == 'PENDING' and mine[0]['nextAction'] in ('ASSESS', 'AWAITING_ASSESSMENT'), mine and (mine[0]['impactStatus'], mine[0]['nextAction']))

# ------------------------------------------------------------------------------------------------ E. the menu
step('E. The menu follows the order of the SOP')
nav = admin.call('GET', '/navigation')


def walk(nodes):
    for n in nodes:
        yield n
        yield from walk(n.get('children') or [])


planning = next((n for n in walk(nav) if n.get('id') == 'training-planning'), None)
order = [c['id'] for c in (planning or {}).get('children', [])]
check('E1 Document Impact Assessment, Training Matrix, Requirements, Activities, Assessments', order[:4] == ['training-document-impact-assessment', 'training-matrices', 'training-requirements', 'training-activities'], order)

# ------------------------------------------------------------------------------------------------ F. the screen
step('F. The screen')
from playwright.sync_api import sync_playwright   # noqa: E402
PW = os.environ['DEVPW']


def login(browser, username):
    ctx = browser.new_context(viewport={'width': 1500, 'height': 1000})
    pg = ctx.new_page()
    pg.set_default_timeout(25000)
    pg.goto('http://localhost:3000/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', username)
    pg.fill('input[name=password]', PW)
    pg.get_by_role('button', name='Sign In').click()
    pg.wait_for_timeout(6000)
    return pg


with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    for username, label in (('admin', 'admin'), ('uat31.head.qc', 'head-qc')):
        pg = login(br, username)
        for word in ('English', 'Tiếng Anh'):
            if pg.get_by_text(word, exact=True).count():
                pg.get_by_text(word, exact=True).first.click()
                break
        if True:      # the language is a setting of the account: put it back to English so that the words below are the ones checked
            pg.wait_for_timeout(1500)
        pg.goto('http://localhost:3000/training-management/document-impact-assessment', wait_until='domcontentloaded')
        pg.wait_for_timeout(6000)
        body_text = pg.locator('body').inner_text()
        check(f'F1 ({label}) the screen has no "Waiting for me" button', 'Waiting for me' not in body_text and 'Chờ tôi' not in body_text, body_text[:300].replace('\n', ' '))
        if username == 'admin':
            check(f'F2 ({label}) the column Action Needed is shown', 'action needed' in body_text.lower(), body_text[:300].replace('\n', ' '))
            first = pg.locator('tbody tr').first.inner_text().replace('\n', ' ')
            check(f'F4 ({label}) the first line is one the department can still act on, not one that is done', any(w in first for w in ('Assess the impact', 'Update the matrix', 'Waiting for the department')), first[:300])
        else:
            # the test heads hold only training.module.view: the e-mail reaches them (a head needs no permission to be told) but they cannot open the screen, which is why the people who hold
            # training.matrix.manage are told as well when the head cannot assess
            check(f'F3 ({label}) a head without training.matrix.view is shown Access Denied, not an empty screen', 'Access Denied' in body_text, body_text[:300].replace('\n', ' '))
        pg.screenshot(path=os.path.join(SHOTS, f'impact-{label}.png'))
        # is the Department filter changeable? (a person without training.scope.all must not be able to change it)
        sel = pg.get_by_label('Department').first if pg.get_by_label('Department').count() else None
        disabled = None
        if sel is not None:
            try:
                disabled = sel.is_disabled()
            except Exception:
                disabled = None
        print(f'   ({label}) Department control disabled = {disabled}')
    br.close()

bad = [r for r in results if not r[1]]
print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed")
json.dump(results, open(os.path.join(HERE, 'results.json'), 'w'), indent=1)
sys.exit(1 if bad else 0)
