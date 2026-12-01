"""DEV only (2026-12-01, DEC-TRAINING-2026-12-01-01): the impact assessment is signed only when it says that no training is required.
Two new documents "RUN30B sign ..." (owner Quality Assurance, whose head the actor is): on the first, "Training is needed" is saved with NO signature (signature_id empty); on the second, "No training impact" is refused without a signature
and accepted with one. DEVPW from the environment, never written. Nothing is deleted.   Run:  DEVPW=... python e2e_assess_signature_only_for_no_training.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt, sign   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
qa_dept = sql("select id from departments where name = 'Quality Assurance'")[0][0]
stamp = time.strftime('%H%M%S')


def new_document(label):
    body = {'documentName': f'RUN30B sign {label} {stamp}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance', 'author': admin.user['id'],
            'language': 'English', 'description': 'RUN30B signature only for no training', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
            'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [qa_dept]}
    doc = admin.call('POST', '/documents', body)
    line = admin.call('GET', f"/training/document-impact-assessments?limit=20&search={doc['documentNumber']}&departmentId={qa_dept}")['data'][0]
    return doc['documentNumber'], line['id']


def signature_of(line_id):
    return sql(f"select outcome, (signature_id is not null)::text, reason from training_impact_assessments where distribution_id = '{line_id}' order by assessed_at desc limit 1")[0]


step('"Training is needed": saved with no signature')
n1, l1 = new_document('needed')
pos = admin.call('GET', f'/training/impact-lines/{l1}/positions?limit=2&sortBy=name')['data']
code, d, text = attempt(admin, 'POST', f'/training/impact-lines/{l1}/assessment', {'outcome': 'TRAINING_NEEDED', 'positionIds': [p['id'] for p in pos[:2]]})
check(f'{n1}: saved without a signature token (200)', code == 200, (code, text[:160]))
row = signature_of(l1)
check('the stored assessment has no signature and the outcome the server worked out', row[0] in ('MATRIX_UPDATE_NEEDED', 'MATRIX_ALREADY_COVERS') and row[1] in ('f', 'false'), row)

step('"No training impact": the signature is still required')
n2, l2 = new_document('none')
code, d, text = attempt(admin, 'POST', f'/training/impact-lines/{l2}/assessment', {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN30B editorial change', 'positionIds': []})
check(f'{n2}: refused without a signature (TRAINING_SIGNATURE_REQUIRED)', code == 400 and 'SIGNATURE_REQUIRED' in text, (code, text[:160]))
code, d, text = attempt(admin, 'POST', f'/training/impact-lines/{l2}/assessment', {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN30B editorial change', 'positionIds': [], 'signatureToken': sign(admin)})
check('accepted with a signature (200)', code == 200, (code, text[:160]))
row = signature_of(l2)
check('the stored assessment is signed and carries the reason', row[0] == 'NO_TRAINING_IMPACT' and row[1] in ('t', 'true') and 'editorial' in (row[2] or ''), row)
