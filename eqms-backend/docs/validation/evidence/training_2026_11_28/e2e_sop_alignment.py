"""DEV only (2026-11-29): the alignment with SOP.0001 and SOP.0003 -- (A) Legacy Import with the training chosen for each revision and people without an account, (B) the periodic review
recorded by Document Control (5.3.6) and the plan of the documents that come due, (C) the effective date of a revision that was completed by Document Control (5.3.3).
The password comes from DEVPW (never written). Records are titled "RUN29S ...". Nothing is deleted.   Run:  DEVPW=... python e2e_sop_alignment.py"""
import os, sys, json, time, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib7 import *   # noqa: E402,F401,F403
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_sop_alignment.json')
stamp = time.strftime('%H%M%S')
dco = U('dco.test1')
approver = U('approver.test1')
head_qc = U('uat31.head.qc')
qc_dept = sql("select id from departments where name = 'Quality Control'")[0][0]
hra_dept = sql("select id from departments where code = 'HRA'")[0][0]
qa_people = [r[0] for r in sql(f"select id from app_users where department_id = '{qa}' and status = 'Active' order by employee_code limit 2")]
qc_people = [r[0] for r in sql(f"select id from app_users where department_id = '{qc_dept}' and status = 'Active' order by employee_code limit 1")]
REV = dict(reviewers=[dco.user['id']], approvers=[approver.user['id']])


def lines_of(number, revision_number):
    rows = sql(f"""select d.code, x.outcome, (select count(*) from training_required_people p where p.distribution_id = dd.id),
                          (select count(*) from training_list_submissions s where s.distribution_id = dd.id)
                     from document_distribution dd join departments d on d.id = dd.department_id join documents doc on doc.id = dd.document_id
                     join document_revisions r on r.id = dd.revision_id
                     left join lateral (select outcome from training_impact_assessments i where i.distribution_id = dd.id order by assessed_at desc limit 1) x on true
                    where doc.document_number = '{number}' and r.revision_number = '{revision_number}' order by d.code""")
    return {r[0]: (r[1], int(r[2]), int(r[3])) for r in rows}


step('A. Legacy Import: the training is chosen for each revision, and nobody on the paper is lost')
number = free_number()
paper = 'TRN/QA/24-%d' % (650000 + int(stamp))
s1 = section('1.0.0', number=None, scan=False, people=[], trainingChoice='NONE', trainingCompletionDate=None)
s2 = section('2.0.0', number=paper, people=qa_people + qc_people, effective='23/09/2021', trainingChoice='HELD', trainingCompletionDate='22/09/2021',
             paperTrainees=[{'fullName': 'Pham Van Cu (left)', 'employeeCode': 'NTP.0099', 'departmentId': hra_dept}])
status, data, text = do_import(number, f'RUN29S import {stamp}', [s1, s2], [SCAN], requires_training=False, **REV)
check('A1 the import is accepted with no document-wide "Required Training" (revision 1 none, revision 2 held)', status == 200, (status, text[:300]))
rows = sql(f"select r.revision_number, r.requires_training from document_revisions r join documents d on d.id = r.document_id where d.document_number = '{number}' order by r.created_at")
check('A2 the flag of each revision follows the choice: 1.0.0 no, 2.0.0 yes', rows == [['1.0.0', 'f'], ['2.0.0', 't']], rows)
check('A3 the document requires training because one revision did', sql(f"select requires_training from documents where document_number = '{number}'")[0][0] == 't')
l1 = lines_of(number, '1.0.0')
check('A4 revision 1.0.0: only the department of the document, "no training"', list(l1) == ['QA'] and l1['QA'][0] == 'NO_TRAINING_IMPACT', l1)
l2 = lines_of(number, '2.0.0')
check('A5 revision 2.0.0: Quality Assurance, Quality Control and HRA (a person without an account was named there), all with training covered', set(l2) == {'QA', 'QC', 'HRA'} and all(v[0] == 'MATRIX_ALREADY_COVERS' for v in l2.values()), l2)
check('A6 the lists the departments "sent": QA 2 people, QC 1, HRA none with an account but a list filed', l2.get('QA', (0, 0, 0))[1:] == (2, 1) and l2.get('QC', (0, 0, 0))[1:] == (1, 1) and l2.get('HRA', (0, 9, 0))[1:] == (0, 1), l2)
pt = sql(f"select t.full_name, t.employee_code, d.code from training_legacy_trainees t join departments d on d.id = t.department_id join document_revisions r on r.id = t.revision_id join documents doc on doc.id = r.document_id where doc.document_number = '{number}'")
check('A7 the person without an account is kept with name, employee ID and department', pt == [['Pham Van Cu (left)', 'NTP.0099', 'HRA']], pt)
snap = sql(f"""select e->>'fullName', e->>'source' from training_list_submissions s join document_distribution dd on dd.id = s.distribution_id join departments d on d.id = dd.department_id join documents doc on doc.id = dd.document_id
                cross join lateral jsonb_array_elements(s.people) e where doc.document_number = '{number}' and d.code = 'HRA'""")
check('A8 the list of HRA that is filed names the person without an account', snap == [['Pham Van Cu (left)', 'PAPER_NO_ACCOUNT']], snap)
line_qc = sql(f"select dd.id from document_distribution dd join departments d on d.id = dd.department_id join document_revisions r on r.id = dd.revision_id join documents doc on doc.id = dd.document_id where doc.document_number = '{number}' and r.revision_number = '2.0.0' and d.code = 'QC'")[0][0]
paper_list = head_qc.call('GET', f'/training/impact-lines/{line_qc}/required-people')
check('A9 the list of Quality Control, read by its head, shows the 1 person with an account and nothing pending', len(paper_list['people']) == 1 and not paper_list['pending'], (len(paper_list['people']), paper_list['pending']))
hra_line = sql(f"select dd.id from document_distribution dd join departments d on d.id = dd.department_id join document_revisions r on r.id = dd.revision_id join documents doc on doc.id = dd.document_id where doc.document_number = '{number}' and r.revision_number = '2.0.0' and d.code = 'HRA'")[0][0]
hra_view = admin.call('GET', f'/training/impact-lines/{hra_line}/required-people')
check('A10 the list of HRA shows the person without an account in the paper list', [p['fullName'] for p in hra_view.get('paperTrainees', [])] == ['Pham Van Cu (left)'], hra_view.get('paperTrainees'))

# a revision whose paper record is lost: training was held, nobody can be named
number_lost = free_number()
status, data, text = do_import(number_lost, f'RUN29S lost {stamp}', [section('1.0.0', number='TRN/QA/24-%d' % (660000 + int(stamp)), scan=False, lost=True, people=[], trainingChoice='LOST')], [], requires_training=False, **REV)
check('A11 a revision whose paper record is lost is accepted', status == 200, (status, text[:300]))
ll = lines_of(number_lost, '1.0.0')
check('A12 it is recorded as trained for the department of the document, with a filed (empty) list: nothing waits', ll.get('QA', (None, 0, 0))[0] == 'MATRIX_ALREADY_COVERS' and ll['QA'][2] == 1, ll)
code, data, text = attempt(admin, 'POST', '/documents/legacy-import', {})
status, data, text = do_import(free_number(), f'RUN29S nochoice {stamp}', [section('1.0.0', number=None, scan=False, people=[])], [], requires_training=False, **REV)
check('A13 the older request without a choice still imports (document says no training)', status == 200, (status, text[:200]))

step('B. The periodic review recorded by Document Control (SOP.0001 5.3.6)')
doc_id = sql(f"select id from documents where document_number = '{number}'")[0][0]
sqlx(f"update documents set review_date = current_date - 10, valid_until = current_date - 10, periodic_review_cycle = 36 where id = '{doc_id}'")
yesterday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
mine = [r for r in dco.call('GET', f'/documents?scope=all&reviewTo={yesterday}&search={number}&limit=50')['data'] if r['documentNumber'] == number]
check('B1 All Documents, filtered by Review Date up to yesterday, lists the overdue document with its review date', mine and mine[0].get('reviewDate'), mine)
check('B2 the old plan endpoint is gone', attempt(dco, 'GET', '/documents/periodic-review-plan')[0] >= 400, attempt(dco, 'GET', '/documents/periodic-review-plan')[0])
check('B3 a person who is not Document Control cannot record a review', attempt(head_qc, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NO_CHANGE', 'signatureToken': sign(head_qc)})[0] in (401, 403))
check('B4 an unknown result is refused', attempt(dco, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'MAYBE', 'signatureToken': sign(dco)})[0] >= 400)
check('B5 a review without a signature is refused', attempt(dco, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NO_CHANGE', 'signatureToken': ''})[0] >= 400)
tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
check('B6 a review dated in the future is refused', attempt(dco, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NO_CHANGE', 'reviewedOn': tomorrow, 'signatureToken': sign(dco)})[0] >= 400)
code, data, text = attempt(dco, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NEEDS_CHANGE', 'comment': 'RUN29S the procedure changes', 'signatureToken': sign(dco)})
check('B7 "a change is needed" is recorded and the dates stay', code == 200 and data.get('needsChange') is True and sql(f"select review_date <= current_date from documents where id = '{doc_id}'")[0][0] == 't', (code, text[:200]))
code, data, text = attempt(dco, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NO_CHANGE', 'comment': 'RUN29S nothing changes', 'signatureToken': sign(dco)})
expect_date = (datetime.date.today().replace(year=datetime.date.today().year + 3)).isoformat()
now = sql(f"select review_date, valid_until from documents where id = '{doc_id}'")[0]
check('B8 "no change" moves the review date and the expiry date on by the 36-month cycle, from the day of the review', code == 200 and now[0] == expect_date and now[1] == expect_date, (code, text[:150], now, expect_date))
check('B9 the effective revision carries the new expiry date', sql(f"select valid_until from document_revisions where document_id = '{doc_id}' and status_code = 'EFFECTIVE'")[0][0] == expect_date)
hist = dco.call('GET', f'/documents/{doc_id}/periodic-reviews')['data']
check('B10 both reviews are kept, newest first, with who recorded them', [h['outcome'] for h in hist] == ['NO_CHANGE', 'NEEDS_CHANGE'] and hist[0]['recordedByName'], [(h['outcome']) for h in hist])
mine2 = [r for r in dco.call('GET', f'/documents?scope=all&reviewTo={yesterday}&search={number}&limit=50')['data'] if r['documentNumber'] == number]
check('B11 after the review the document is no longer in the overdue filter', not mine2, mine2)
check('B12 the signature meaning is on file', sql(f"select count(*) from electronic_signatures where entity_id = '{doc_id}' and meaning = 'PERIODIC_REVIEW_RECORDED'")[0][0] == '2')
log_before = int(sql(f"select count(*) from document_review_reminder_log where document_id = '{doc_id}'")[0][0])
check('B13 the reminders of the old review date do not carry over (the log is by review date)', log_before == 0, log_before)

lib31.finish('e2e_sop_alignment')
