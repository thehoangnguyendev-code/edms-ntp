"""One-by-one run, part c: a new revision of the document becomes Effective. The records made from the old revision stop (history kept); a new record is made from the new revision."""
import os
from chain_common import *
from flows31 import admin, dco, qa, publish_revision
DOCX_PATH = 'D:/edms-project/docs/APD.0021.02 Computerised system list.docx'
d = dco if False else lib31.U('dco.test1'); a = lib31.U('user.a.test')
doc = S['documentId']
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
before = d.call('GET', f"/online-records/{S['recordId']}")
check('before: the record is in use and can be opened for update', before['stopped'] is False and before['capabilities']['openForUpdate'] is True, (before['stopped'], before['capabilities']['openForUpdate']))
draft = sql(f"select id from document_revisions where document_id='{doc}' and status_code='DRAFT'")
rid = draft[0][0] if draft else admin.call('POST', f'/documents/{doc}/revisions', {})['id']
admin.upload(f'/revisions/{rid}/upload', 'file', 'APD.0021.02 Computerised system list.docx', open(DOCX_PATH, 'rb').read(), lib31.DOCX)
for who, step in ((admin, 'submit-review'), (dco, 'review/complete')):
    print(step, attempt(who, 'POST', f'/revisions/{rid}/{step}', {'signatureToken': lib31.sign(who), 'comment': 'Revision 2', 'reason': 'Revision 2'})[0])
rows = admin.call('GET', '/training/document-impact-assessments?status=OPEN&limit=100')['data']
for l in [x for x in rows if x['documentNumber'] == S['number']]:
    print('assessment', attempt(admin, 'POST', f"/training/impact-lines/{l['id']}/assessment", {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'Test annex, no training', 'positionIds': [], 'signatureToken': lib31.sign(admin)})[0])
print('approve', attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': lib31.sign(qa), 'comment': 'ok', 'reason': 'ok'})[0])
print('publish', publish_revision(rid))
st = sql(f"select status_code, revision_number from document_revisions where id='{rid}'")[0]
check('the new revision is Effective', st[0] == 'EFFECTIVE', st)
for key in ('recordId', 'recordId2'):
    r = d.call('GET', f"/online-records/{S[key]}")
    check(f"{r['recordNo']} is stopped: it cannot be opened for update, nor its signatures set up", r['stopped'] is True and r['capabilities']['openForUpdate'] is False and r['capabilities']['setUpSignatures'] is False, (r['stopped'], r['capabilities']['openForUpdate']))
code, dd, txt = attempt(lib31.U('dco.test1'), 'POST', f"/online-records/{S['recordId']}/open", {})
check('refused by the server too (ONLINE_RECORD_STOPPED)', code == 409 and 'STOPPED' in txt, f'{code} {txt[:120]}')
check('the history stays: versions and chain are still there', len(d.call('GET', f"/online-records/{S['recordId']}")['versions']) >= 2)
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f"/documents/online-records/{S['recordId']}", 9000)
    check('the screen says the record is no longer used', p.get_by_text('Hồ sơ này không còn được sử dụng.').count() == 1)
    check('no Open to Update on a stopped record', button(p, 'Mở để Cập nhật').count() == 0 and button(p, 'Thiết lập Chữ ký').count() == 0)
    shot(p, 'h07-ho-so-da-dung-su-dung')
    # a new record from the new revision
    b.open(p, f'/documents/{doc}', 9000)
    button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1200)
    p.get_by_role('button', name=re.compile('^Tiếp tục$')).click(); p.wait_for_timeout(1000)
    dlg = p.get_by_role('dialog').locator('visible=true').last
    dlg.get_by_role('textbox').first.fill('Danh mục - revision mới'); p.wait_for_timeout(300)
    code_a = sql("select employee_code from app_users where username='user.a.test'")[0][0]
    dlg.get_by_role('combobox').first.click(); p.wait_for_timeout(700)
    p.locator('input[placeholder]:visible').last.fill(code_a); p.wait_for_timeout(2500)
    p.get_by_role('option', name=re.compile(re.escape(code_a))).first.click(); p.wait_for_timeout(600); dlg.get_by_role('heading').first.click(); p.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
    recs = d.call('GET', f'/online-records/create-options/{doc}')['records']
    new = [r for r in recs if r['name'] == 'Danh mục - revision mới']
    check('a new record is made from the new revision and is in use', len(new) == 1 and d.call('GET', f"/online-records/{new[0]['id']}")['stopped'] is False, recs)
    b.open(p, '/documents/online-records', 9000); p.wait_for_timeout(2500)
    shot(p, 'h08-danh-sach-ho-so-cu-va-moi')
    summary(b)
