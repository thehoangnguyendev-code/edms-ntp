"""Step 3 (API, the normal document flow): upload the APD, submit (admin signs), review (dco.test1 signs), approve (approver.test1 signs), publish until Effective."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.stdout.reconfigure(encoding='utf-8')
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import U, attempt, sql, DOCX
from flows31 import admin, dco, qa, publish_revision

state = json.load(open(os.path.join(HERE, 'state.json'), encoding='utf-8'))
rid = state['revisionId']
status = admin.call('GET', f'/revisions/{rid}').get('status')
print('status', status)
if str(status).upper() == 'DRAFT':
    admin.upload(f'/revisions/{rid}/upload', 'file', 'APD_danh_muc_he_thong_may_tinh_hoa.docx', open(os.path.join(HERE, 'APD_danh_muc_he_thong_may_tinh_hoa.docx'), 'rb').read(), DOCX)
    for who, step in ((admin, 'submit-review'), (dco, 'review/complete'), (qa, 'approve/complete')):
        code, data, text = attempt(who, 'POST', f'/revisions/{rid}/{step}', {'signatureToken': lib31.sign(who), 'comment': 'Online record test', 'reason': 'Online record test'})
        print(step, who.user['username'] if hasattr(who, 'user') else '', code, '' if code == 200 else text[:300])
print('status', admin.call('GET', f'/revisions/{rid}').get('status'))
if str(admin.call('GET', f'/revisions/{rid}').get('status')).upper().replace(' ', '_') != 'EFFECTIVE':
    print('publish', publish_revision(rid))
print('status', admin.call('GET', f'/revisions/{rid}').get('status'))
print(sql(f"select status_code, revision_number, file_name, file_path is not null from document_revisions where id='{rid}'"))
