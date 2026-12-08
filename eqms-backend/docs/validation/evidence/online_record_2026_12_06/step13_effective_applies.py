"""Step 13: continues APD.2376 of step 12 to Effective (training impact assessment, approval, publishing) and checks that the waiting setup came into force."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.stdout.reconfigure(encoding='utf-8')
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import U, attempt, sql
from flows31 import admin, qa, publish_revision

did, number = sql("select id, document_number from documents where document_number='APD.2376'")[0]
rid, status = sql(f"select id, status_code from document_revisions where document_id='{did}'")[0]
activity = sql(f"select coalesce(training_activity_id::text,'-') from document_revisions where id='{rid}'")[0][0]
if activity == '-': activity = (sql(f"select id from training_activities where id::text in (select training_activity_id::text from document_revisions where id='{rid}')") or [[None]])[0][0]
print(number, status, 'activity', activity)
if status == 'PENDING_APPROVAL':
    rows = admin.call('GET', '/training/document-impact-assessments?status=OPEN&limit=100')['data']
    for line in [x for x in rows if x['documentNumber'] == number]:
        code, d, t = attempt(admin, 'POST', f"/training/impact-lines/{line['id']}/assessment", {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'Test annex, no training', 'positionIds': [], 'signatureToken': lib31.sign(admin)})
        print('assessment', code, t[:300])
    code, d, t = attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': lib31.sign(qa), 'comment': 'ok', 'reason': 'ok'})
    print('approve', code, t[:400])
if sql(f"select status_code from document_revisions where id='{rid}'")[0][0] != 'EFFECTIVE':
    print('publish', publish_revision(rid))
status = sql(f"select status_code from document_revisions where id='{rid}'")[0][0]
s = admin.call('GET', f'/online-records/settings/{did}')
ok1 = status == 'EFFECTIVE' and not s['pending'] and s['inForce']['mode'] == 'SINGLE' and s['canCreate']
ok2 = sql(f"select count(*) from audit_logs where entity_id='{did}' and action_type='ONLINE_RECORD_SETTINGS_APPLIED'")[0][0] == '1'
print(('PASS' if ok1 else 'FAIL'), 'Effective: in force, nothing waits', '' if ok1 else (status, s))
print(('PASS' if ok2 else 'FAIL'), 'Audit Trail records that it came into force')
