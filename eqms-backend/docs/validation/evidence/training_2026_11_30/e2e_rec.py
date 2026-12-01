"""DEV only (2026-11-30): SOP.0001 5.3.1 "REC documents skip review and approval". Is a Record (REC) document with no Reviewer and no Approver able to reach Effective?
Password from DEVPW (never written). Records are titled "RUN30 REC". Nothing is deleted. Run:  DEVPW=... python e2e_rec.py"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, mini_docx, DOCX, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_rec.json')
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
stamp = time.strftime('%H%M%S')

step('1. create a Record document with an approver and NO reviewer')
body = {'documentName': f'RUN30 REC {stamp}', 'documentType': 'Record', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance', 'author': admin.user['id'], 'language': 'English',
        'description': 'RUN30 REC', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [], 'approverUserIds': [U('approver.test1').user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []}
code, doc, text = attempt(admin, 'POST', '/documents', body)
check('1.1 the document is created without reviewer and approver', code in (200, 201), (code, text[:400]))
if code not in (200, 201):
    finish('rec'); sys.exit(1)
did, num = doc['id'], doc['documentNumber']
code, rev, text = attempt(admin, 'POST', f'/documents/{did}/revisions', {})
check('1.2 a revision is created', code in (200, 201), (code, text[:400]))
rid = rev['id']
admin.upload(f'/revisions/{rid}/upload', 'file', 'run30-rec.docx', mini_docx('RUN30 REC', ('Purpose', 'Scope')), DOCX)

step('2. submit and see where it goes')
for st in ('submit-review',):
    code, d, text = attempt(admin, 'POST', f'/revisions/{rid}/{st}', {'signatureToken': sign(admin), 'comment': 'RUN30', 'reason': 'RUN30'})
    print(st, code, text[:300])
status = lambda: sql(f"select status_code from document_revisions where id='{rid}'")[0][0]
print('status after submit:', status())
check('2.1 the revision left Draft', status() != 'DRAFT', status())
for st in ('review/complete', 'approve/complete'):
    if status() in ('PENDING_TRAINING', 'READY_FOR_PUBLISHING', 'EFFECTIVE'):
        break
    who = qa
    code, d, text = attempt(who, 'POST', f'/revisions/{rid}/{st}', {'signatureToken': sign(who), 'comment': 'RUN30', 'reason': 'RUN30'})
    print(st, code, text[:300], '->', status())
check('3.1 the revision reaches Ready for Publishing (or later) without any reviewer/approver action', status() in ('READY_FOR_PUBLISHING', 'EFFECTIVE'), status())
finish('rec')
