"""Chain step 1b: the training impact is assessed (no training), the approver approves, the document is published until Effective."""
from chain_common import *
from flows31 import admin, qa, publish_revision
rid, number = S['revisionId'], S['number']
if sql(f"select status_code from document_revisions where id='{rid}'")[0][0] == 'PENDING_APPROVAL':
    rows = admin.call('GET', '/training/document-impact-assessments?status=OPEN&limit=100')['data']
    for line in [x for x in rows if x['documentNumber'] == number]:
        code, d, t = attempt(admin, 'POST', f"/training/impact-lines/{line['id']}/assessment", {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'Test annex, no training', 'positionIds': [], 'signatureToken': lib31.sign(admin)})
        print('assessment', code, t[:200])
    code, d, t = attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': lib31.sign(qa), 'comment': 'ok', 'reason': 'ok'})
    print('approve', code, t[:300])
if sql(f"select status_code from document_revisions where id='{rid}'")[0][0] != 'EFFECTIVE':
    print('publish', publish_revision(rid))
status = sql(f"select status_code from document_revisions where id='{rid}'")[0][0]
check('the document is Effective', status == 'EFFECTIVE', status)
s = admin.call('GET', f"/online-records/settings/{S['documentId']}")
check('the setup came into force: one record, can create', s['inForce']['mode'] == 'SINGLE' and s['canCreate'], s)
with Browser() as b:
    p = b.login('admin'); b.open(p, f"/documents/{S['documentId']}", 9000); snap(p, '02-tai-lieu-hieu-luc'); summary(b)
