"""Chain step 1: the document is made from the real APD file, set up as ONE online record (screen), and taken to Effective (the normal flow)."""
import time
from chain_common import *
from flows31 import admin, dco, qa, publish_revision
DOCX_PATH = 'D:/edms-project/docs/APD.0021.02 Computerised system list.docx'
USER_A = lib31.U('user.a.test')

if not S.get('documentId'):
    name = f'Danh sách hệ thống máy tính hoá - chuỗi chữ ký ({time.strftime("%H%M")})'
    doc = admin.call('POST', '/documents', {'documentName': name, 'documentType': 'Addendum or Annex or Appendix', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
        'author': admin.user['id'], 'language': 'Vietnamese', 'requiresTraining': False, 'description': 'Signature chain test 2026-12-06', 'isTemplate': False,
        'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []})
    rev = admin.call('POST', f"/documents/{doc['id']}/revisions", {})
    keep(documentId=doc['id'], number=doc['documentNumber'], name=name, revisionId=rev['id'])
    print('document', S['number'])

rid = S['revisionId']
status = str(admin.call('GET', f'/revisions/{rid}').get('status')).upper()
with Browser() as b:
    p = b.login('admin')
    if status == 'DRAFT':
        codes = {u: sql(f"select employee_code from app_users where username='{u}'")[0][0] for u in ('user.a.test', 'approver.test1')}
        TAB = re.compile('Cách sử dụng tài liệu', re.I)
        b.open(p, f"/documents/{S['documentId']}", 10000)
        p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(2500)
        panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]')
        panel.locator('input[type=radio]').nth(1).check(force=True); p.wait_for_timeout(600)
        for n, who in enumerate(('user.a.test', 'approver.test1')):
            panel.get_by_role('combobox').nth(n).click(); p.wait_for_timeout(800)
            p.locator('input[placeholder]:visible').last.fill(codes[who]); p.wait_for_timeout(2500)
            p.get_by_role('option', name=re.compile(re.escape(codes[who]))).first.click(); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(500)
        panel.scroll_into_view_if_needed(); snap(p, '01-cach-su-dung-mot-ho-so')
        button(p, 'Lưu').click(); p.wait_for_timeout(5000)
        saved = admin.call('GET', f"/online-records/settings/{S['documentId']}")
        check('saved: one record, one updater, one approver', saved['mode'] == 'SINGLE' and len(saved['maintainers']) == 1 and saved['approver'], saved)
        print('maintainer', [m['fullName'] for m in saved['maintainers']])
        admin.upload(f'/revisions/{rid}/upload', 'file', 'APD.0021.02 Computerised system list.docx', open(DOCX_PATH, 'rb').read(), lib31.DOCX)
        for who, step in ((admin, 'submit-review'), (dco, 'review/complete'), (qa, 'approve/complete')):
            code, data, text = attempt(who, 'POST', f'/revisions/{rid}/{step}', {'signatureToken': lib31.sign(who), 'comment': 'Chain test', 'reason': 'Chain test'})
            print(step, code, '' if code == 200 else text[:200])
        if str(admin.call('GET', f'/revisions/{rid}').get('status')).upper().replace(' ', '_') != 'EFFECTIVE':
            print('publish', publish_revision(rid))
    final = str(admin.call('GET', f'/revisions/{rid}').get('status'))
    check('the document is Effective', final.upper().replace(' ', '_') == 'EFFECTIVE', final)
    b.open(p, f"/documents/{S['documentId']}", 9000); snap(p, '02-tai-lieu-hieu-luc')
    summary(b)
