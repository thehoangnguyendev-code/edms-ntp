"""Footer run, part a (API only): a new document with ONE record (nobody named as approver), Effective; the DCO creates the record and opens the signature setup. State in chain_state.json of this run."""
import time
from chain_common import *
from flows31 import admin, dco, qa, publish_revision
DOCX_PATH = 'D:/edms-project/docs/APD.0021.02 Computerised system list.docx'
a = lib31.U('user.a.test')
name = f'Danh sách hệ thống máy tính hoá - nút chân trang ({time.strftime("%H%M")})'
doc = admin.call('POST', '/documents', {'documentName': name, 'documentType': 'Addendum or Annex or Appendix', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
    'author': admin.user['id'], 'language': 'Vietnamese', 'requiresTraining': False, 'description': 'Footer buttons test 2026-12-06', 'isTemplate': False,
    'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []})
rev = admin.call('POST', f"/documents/{doc['id']}/revisions", {})
rid = rev['id']; keep(documentId=doc['id'], number=doc['documentNumber'], name=name, revisionId=rid)
saved = admin.call('PUT', f"/online-records/settings/{doc['id']}", {'mode': 'SINGLE', 'approverUserId': None, 'maintainerUserIds': [a.user['id']], 'appendOnly': False})
check('the document is saved with one updater and nobody named as approver', saved['mode'] == 'SINGLE' and not saved.get('approver') and len(saved['maintainers']) == 1, saved)
admin.upload(f'/revisions/{rid}/upload', 'file', 'APD.0021.02 Computerised system list.docx', open(DOCX_PATH, 'rb').read(), lib31.DOCX)
for who, step in ((admin, 'submit-review'), (dco, 'review/complete')):
    print(step, attempt(who, 'POST', f'/revisions/{rid}/{step}', {'signatureToken': lib31.sign(who), 'comment': 'Footer test', 'reason': 'Footer test'})[0])
rows = admin.call('GET', '/training/document-impact-assessments?status=OPEN&limit=100')['data']
for l in [x for x in rows if x['documentNumber'] == doc['documentNumber']]:
    print('assessment', attempt(admin, 'POST', f"/training/impact-lines/{l['id']}/assessment", {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'Test annex, no training', 'positionIds': [], 'signatureToken': lib31.sign(admin)})[0])
print('approve', attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': lib31.sign(qa), 'comment': 'ok', 'reason': 'ok'})[0])
print('publish', publish_revision(rid))
st = sql(f"select status_code from document_revisions where id='{rid}'")[0][0]
check('the document is Effective', st == 'EFFECTIVE', st)
d = lib31.U('dco.test1')
rec = d.call('POST', '/online-records', {'documentId': doc['id'], 'name': ''})
keep(recordId=rec['id'], recordNo=rec['recordNo'])
print('record', rec['recordNo'])
