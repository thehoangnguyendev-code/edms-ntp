"""DEV only (2026-12-01): API proof of the Document Impact Assessment detail (DEC-TRAINING-2026-12-01-02).
Creates "RUN30E ..." (owner Quality Assurance, distributed to Quality Control), the department of QA assesses it three times (training needed -> a person added and the list sent -> no training impact,
which replaces the list -> training needed again), then checks who may open what. DEVPW from the environment, never written.   Run:  DEVPW=... python e2e_impact_detail_api.py
Writes impact_detail_state.json (line ids for the screenshot script)."""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, sign, attempt   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

admin, dco, qa, qc_head, qa_only = U('admin'), U('dco.test1'), U('approver.test1'), U('uat31.head.qc'), U('trainer.test1')
DEPT = {r[1]: r[0] for r in sql("select id, name from departments where name in ('Quality Control','Quality Assurance')")}
fails = []


def check(label, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + label + (f'   [{detail}]' if detail else ''))
    if not ok: fails.append(label)


doc = admin.call('POST', '/documents', {'documentName': f'RUN30E detail {time.strftime("%H%M%S")}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
    'author': admin.user['id'], 'language': 'English', 'description': 'RUN30E', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
    'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [DEPT['Quality Control']]})
NUM = doc['documentNumber']; print('document', NUM)


def line_of(client, dept):
    rows = client.call('GET', f"/training/document-impact-assessments?limit=50&search={NUM}&departmentId={DEPT[dept]}")['data']
    return rows[0] if rows else None


qa_line, qc_line = line_of(admin, 'Quality Assurance'), line_of(admin, 'Quality Control')
LID = qa_line['id']
position = admin.call('GET', f'/training/impact-lines/{LID}/positions?limit=10')['data'][0]['id']

# 1. training needed (not signed), then the working list gets a person added by hand and is sent (signed)
c, _, t = attempt(admin, 'POST', f'/training/impact-lines/{LID}/assessment', {'outcome': 'TRAINING_NEEDED', 'positionIds': [position]}); check('assessment 1: training needed', c == 200, t[:120])
eligible = admin.call('GET', f'/training/impact-lines/{LID}/eligible-people?limit=50')['data']
on_list = {p['personId'] for p in admin.call('GET', f'/training/impact-lines/{LID}/required-people')['people']}
extra = next(p for p in eligible if p['id'] not in on_list)
c, _, t = attempt(admin, 'POST', f'/training/impact-lines/{LID}/required-people', {'personIds': [extra['id']], 'reason': 'Covers the night shift'}); check('a person added by hand', c == 200, t[:120])
c, _, t = attempt(admin, 'POST', f'/training/impact-lines/{LID}/required-people/submit', {'signatureToken': sign(admin)}); check('the list is sent (signed)', c == 200, t[:120])
# 2. no training impact (signed): the list that exists is kept and cleared
c, _, t = attempt(admin, 'POST', f'/training/impact-lines/{LID}/assessment', {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'Editorial change only', 'positionIds': [], 'signatureToken': sign(admin)}); check('assessment 2: no training impact', c == 200, t[:120])
# 3. training needed again: nothing to keep (the list was empty)
c, _, t = attempt(admin, 'POST', f'/training/impact-lines/{LID}/assessment', {'outcome': 'TRAINING_NEEDED', 'positionIds': [position]}); check('assessment 3: training needed again', c == 200, t[:120])

# ---- what is kept
hist = sql(f"select count(*) from training_required_people_history where distribution_id = '{LID}'")[0][0]
check('exactly one list was kept (the one assessment 2 replaced; assessment 3 found an empty list)', hist == '1', hist)
snap = sql(f"select jsonb_array_length(people) from training_required_people_history where distribution_id = '{LID}'")[0][0]
check('the kept list holds the 2 people (by position + added by hand)', int(snap) >= 2, snap)
import subprocess
r = subprocess.run(['docker', 'exec', '-i', 'eqms-postgres', 'psql', '-U', 'eqms', '-d', 'eqms-database', '-q', '-c', f"update training_required_people_history set people = '[]' where distribution_id = '{LID}'"], capture_output=True, text=True, encoding='utf-8')
check('the kept list cannot be changed (database trigger)', r.returncode != 0 or 'ERROR' in r.stderr, r.stderr.strip()[:90])

# ---- the detail, for the person who may see all departments
d = admin.call('GET', f'/training/impact-lines/{LID}/detail')
check('detail (all departments): own line, can assess, can open', d['canOpen'] is True and d['canAssess'] is True and d['departmentName'] == 'Quality Assurance', json.dumps({k: d[k] for k in ('canOpen', 'canAssess', 'nextAction')}))
a = admin.call('GET', f'/training/impact-lines/{LID}/assessments?limit=10')
check('assessment history: 3 rows, latest first', a['pagination']['total'] == 3 and [r['outcome'] for r in a['data']][1] == 'NO_TRAINING_IMPACT', str([r['outcome'] for r in a['data']]))
no_impact = a['data'][1]
check('the signed assessment shows its reason and signature; it replaced a list', no_impact['signed'] is True and no_impact['reason'] == 'Editorial change only' and no_impact['hasPreviousList'] is True)
check('the other two are not signed and replaced no list', [r['signed'] for r in a['data']] == [False, True, False] and [r['hasPreviousList'] for r in a['data']] == [False, True, False])
people = admin.call('GET', f"/training/impact-lines/{LID}/assessments/{no_impact['id']}/people")['people']
check('the list the assessment replaced can be read (with the person added by hand and the reason)', any(p['source'] == 'ADDED' and p['reason'] == 'Covers the night shift' for p in people), str(len(people)))
s = admin.call('GET', f'/training/impact-lines/{LID}/submissions?limit=10')
check('one list was sent to Document Control', s['pagination']['total'] == 1 and s['data'][0]['signed'] is True and s['data'][0]['peopleCount'] >= 2)
sp = admin.call('GET', f"/training/impact-lines/{LID}/submissions/{s['data'][0]['id']}/people")['people']
check('the list as it was sent can be read', len(sp) == s['data'][0]['peopleCount'])

# ---- another department: listed, never opened
other_list = qc_head.call('GET', f"/training/document-impact-assessments?limit=50&search={NUM}&departmentId={DEPT['Quality Assurance']}")['data']
check('a head of another department sees the QA line in the list', len(other_list) == 1 and other_list[0]['departmentName'] == 'Quality Assurance')
check('... but cannot open it, assess it or send its list', other_list[0]['canOpen'] is False and other_list[0]['canAssess'] is False and other_list[0]['canSendList'] is False)
for label, path in (('detail', f'/detail'), ('assessments', '/assessments'), ('submissions', '/submissions'), ('people of a kept list', f"/assessments/{no_impact['id']}/people"), ('people of a sent list', f"/submissions/{s['data'][0]['id']}/people"), ('required people', '/required-people')):
    c, _, t = attempt(qc_head, 'GET', f'/training/impact-lines/{LID}{path}', None)
    check(f'another department: {label} is refused', c == 403, f'{c} {t[:70]}')
own = line_of(qc_head, 'Quality Control')
check('its own line (QC) opens', own is not None and own['canOpen'] is True and own['canAssess'] is True)
c, _, t = attempt(qc_head, 'GET', f"/training/impact-lines/{qc_line['id']}/detail", None); check('own line detail: 200', c == 200, str(c))
c, _, t = attempt(qa_only, 'GET', f"/training/impact-lines/{qc_line['id']}/detail", None); check('QA person without the all-departments level: QC detail refused', c == 403, str(c))
qd = admin.call('GET', f"/training/impact-lines/{qc_line['id']}/detail"); check('all-departments level: QC detail opens (read only: cannot assess)', qd['canOpen'] is True and qd['canAssess'] is False, json.dumps({k: qd[k] for k in ('canOpen', 'canAssess')}))
c, _, t = attempt(qc_head, 'GET', '/training/impact-lines/00000000-0000-0000-0000-000000000000/detail', None); check('an unknown line is not revealed (403 like any other)', c == 403, str(c))

json.dump({'number': NUM, 'qaLine': LID, 'qcLine': qc_line['id'], 'qaDept': DEPT['Quality Assurance']}, open(os.path.join(HERE, 'impact_detail_state.json'), 'w'))
print('\nFAILED:' if fails else '\nALL PASS', fails if fails else '')
sys.exit(1 if fails else 0)
