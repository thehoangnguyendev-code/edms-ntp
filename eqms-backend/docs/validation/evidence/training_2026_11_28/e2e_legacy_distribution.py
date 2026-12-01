"""DEV only (2026-11-29): Legacy Import and the Distribution List. A document imported from paper gets the Distribution List the paper training record says (the department of each person named on it),
each department recorded as assessed with its list of people filed as sent; a document with no paper training gets "no training"; and the first upgrade of an imported document starts from that list.
The password comes from DEVPW (never written). Records are titled "RUN29L ...". Nothing is deleted.   Run:  DEVPW=... python e2e_legacy_distribution.py"""
import os, sys, json, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib7 import *   # noqa: E402,F401,F403  (admin, sql, check, step, sign, attempt, do_import, section, free_number, qa, ...)
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_legacy_distribution.json')

stamp = time.strftime('%H%M%S')
qc_dept = sql("select id from departments where name = 'Quality Control'")[0][0]
qa_people = sql(f"select id from app_users where department_id = '{qa}' and status = 'Active' order by employee_code limit 2")
qc_people = sql(f"select id from app_users where department_id = '{qc_dept}' and status = 'Active' order by employee_code limit 1")
qa_people = [r[0] for r in qa_people]
qc_people = [r[0] for r in qc_people]
check('0 there are people of Quality Assurance and Quality Control to name on the paper', len(qa_people) == 2 and len(qc_people) == 1, (len(qa_people), len(qc_people)))


def lines_of(document_number):
    rows = sql(f"""select d.name, x.outcome, (select count(*) from training_required_people p where p.distribution_id = dd.id),
                          (select count(*) from training_list_submissions s where s.distribution_id = dd.id), dd.locked
                     from document_distribution dd join departments d on d.id = dd.department_id join documents doc on doc.id = dd.document_id
                     left join training_impact_assessments x on x.distribution_id = dd.id
                    where doc.document_number = '{document_number}' and dd.revision_id is not null order by d.name""")
    return {r[0]: (r[1], int(r[2]), int(r[3]), r[4] == 't') for r in rows}


step('1. A document imported with a paper training record')
number = free_number()
paper = 'TRN/QA/24-%d' % (600000 + int(stamp))
status, data, text = do_import(number, f'RUN29L trained {stamp}', [section('1.0.0', number=paper, people=qa_people + qc_people)], [SCAN], reviewers=[U('dco.test1').user['id']], approvers=[U('approver.test1').user['id']])
check('1.1 the import is accepted', status == 200, (status, text[:300]))
got = lines_of(number)
check('1.2 the Distribution List has Quality Assurance (the department of the document) and Quality Control (the department of a person on the paper)', set(got) == {'Quality Assurance', 'Quality Control'}, got)
check('1.3 each is recorded as assessed: training covered, with the people of the paper', got.get('Quality Assurance', (0,))[0] == 'MATRIX_ALREADY_COVERS' and got.get('Quality Control', (0,))[0] == 'MATRIX_ALREADY_COVERS', got)
check('1.4 the list of each department is the one on the paper, filed as sent (2 and 1 people)', got.get('Quality Assurance', (0, 0, 0))[1:3] == (2, 1) and got.get('Quality Control', (0, 0, 0))[1:3] == (1, 1), got)
check('1.5 the owner department is locked on the list', got.get('Quality Assurance', (0, 0, 0, False))[3] is True, got)
revision_id = [r[0] for r in revision_of(number)][0]
for dept_name, dept_id in (('Quality Assurance', qa), ('Quality Control', qc_dept)):
    mine = admin.call('GET', f'/training/document-impact-assessments?limit=50&search={number}&departmentId={dept_id}')['data']
    check(f'1.6 Document Impact Assessment shows {dept_name} as Done, nothing waiting', mine and mine[0]['impactStatus'] == 'DONE' and not mine[0]['listPending'], mine and (mine[0]['impactStatus'], mine[0]['listPending'], mine[0]['nextAction']))
tab = admin.call('GET', f'/revisions/{revision_id}/distribution')
check('1.7 the revision shows the list on its Distribution List tab', len(tab['lines']) == 2, [(l['departmentName'], l.get('stage')) for l in tab['lines']])

step('2. A document imported with no paper training')
number2 = free_number()
status, data, text = do_import(number2, f'RUN29L not trained {stamp}', [section('1.0.0', number=None, scan=False, people=[])], [], requires_training=False, reviewers=[U('dco.test1').user['id']], approvers=[U('approver.test1').user['id']])
check('2.1 the import is accepted', status == 200, (status, text[:300]))
got2 = lines_of(number2)
check('2.2 only the department of the document, recorded as "no training"', list(got2) == ['Quality Assurance'] and got2['Quality Assurance'][0] == 'NO_TRAINING_IMPACT', got2)

step('3. The first upgrade of an imported document starts from its list')

code, data, text = attempt(admin, 'POST', f'/revisions/{revision_id}/upgrade', {})
check('3.1 the upgrade creates a draft revision', code == 200, (code, text[:300]))
if code == 200:
    new_rev = data['id']
    nl = admin.call('GET', f'/revisions/{new_rev}/distribution')
    check('3.2 the new revision has the same two departments', sorted(l['departmentName'] for l in nl['lines']) == ['Quality Assurance', 'Quality Control'], [l['departmentName'] for l in nl['lines']])
    check('3.3 and every department has to assess again (nothing carried over)', all(l.get('impactStatus') == 'PENDING' for l in nl['lines']), [(l['departmentName'], l.get('impactStatus')) for l in nl['lines']])

lib31.finish('e2e_legacy_distribution')
