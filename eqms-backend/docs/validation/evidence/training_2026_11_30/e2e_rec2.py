"""DEV only (2026-11-30): continues e2e_rec.py on the REC revision it left in Pending Approval: the head of Quality Assurance says "no training impact", then the approver approves."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_rec.json')
admin, qa = U('admin'), U('approver.test1')
row = sql("select dr.id, dr.document_number from document_revisions dr where dr.document_number like 'REC.%' and dr.status_code='PENDING_APPROVAL' order by dr.created_at desc limit 1")[0]
rid, num = row
dept = sql("select id from departments where name='Quality Assurance'")[0][0]
lines = admin.call('GET', f'/training/document-impact-assessments?limit=50&search={num}&departmentId={dept}')['data']
step('REC ' + num)
check('4.1 one assessment line for Quality Assurance', len(lines) == 1, len(lines))
code, d, text = attempt(admin, 'POST', f"/training/impact-lines/{lines[0]['id']}/assessment", {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN30 a record', 'positionIds': [], 'signatureToken': sign(admin)})
check('4.2 the head says no training impact', code == 200, (code, text[:300]))
code, d, text = attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': sign(qa), 'comment': 'RUN30', 'reason': 'RUN30'})
st = sql(f"select status_code from document_revisions where id='{rid}'")[0][0]
check('4.3 the approval completes and the revision is Ready for Publishing', code == 200 and st == 'READY_FOR_PUBLISHING', (code, text[:300], st))
finish('rec2')
