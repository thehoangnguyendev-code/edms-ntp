"""Chain step 8: after the meanings of the online record signatures were made short (V935), one more update is signed by all and the PDF is read: the signature text is short."""
from chain_common import *
import fitz
RID = S['recordId']
api = {u: lib31.U(u) for u in ('user.a.test', 'dco.test1', 'user.c.test', 'admin')}
rows = {r['code']: r['displayName'] for r in lib31.U('admin').call('GET', '/settings/electronic-signature/meanings/page?limit=100&search=ONLINE_RECORD')['data']}
print(rows)
check('the meanings of the online record signatures are short', rows.get('ONLINE_RECORD_SUBMITTED') == 'Submitted' and rows.get('ONLINE_RECORD_SIGNED') == 'Signed', rows)
w0 = api['admin'].call('GET', f'/online-records/{RID}')['workingVersion']
if w0 and w0['status'] == 'EDITING':
    print('discard', attempt(api['user.a.test'], 'POST', f"/online-records/versions/{w0['id']}/discard", {'reason': 'Gõ nhầm dòng, làm lại'})[0])
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    with p.context.expect_page() as popup:
        (button(p, 'Tiếp tục Cập nhật') if button(p, 'Tiếp tục Cập nhật').count() else button(p, 'Mở để Cập nhật')).click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    e.mouse.click(1266, 806); e.wait_for_timeout(500); e.keyboard.press('End'); e.keyboard.press('Tab'); e.wait_for_timeout(500)
    for i, value in enumerate(('3', 'LIMS', 'LIMS-001', 'Server', 'Phòng QC', 'Quản lý mẫu', 'LIMS v1', '1.0.0', 'GAMP 4', 'Đã thẩm định')):
        e.keyboard.type(value, delay=40)
        if i < 9: e.keyboard.press('Tab')
        e.wait_for_timeout(250)
    e.wait_for_timeout(5000)
    button(e, 'Gửi Phê duyệt').click(); e.wait_for_timeout(1000)
    dlg = e.get_by_role('dialog').locator('visible=true').last
    dlg.locator('textarea').fill('Báo cáo thẩm định LIMS'); e.wait_for_timeout(500)
    dlg.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); e.wait_for_timeout(1500)
    sign(e, 'user.a.test', 'Người cập nhật ký ô 1'); e.wait_for_timeout(25000)
    w = api['admin'].call('GET', f'/online-records/{RID}')['workingVersion']
    check('submitted', w and w['status'] == 'PENDING_APPROVAL', w)
    for u in ('dco.test1', 'user.c.test', 'admin'):
        code, d, t = attempt(api[u], 'POST', f"/online-records/versions/{w['id']}/sign", {'reason': 'ký', 'signatureToken': lib31.sign(api[u])})
        check(f'{u} signs', code == 200, f'{code} {t[:120]}')
    d = api['user.a.test'].call('GET', f'/online-records/{RID}')
    vid = d['currentVersion']['id']
    pdf = api['user.a.test'].call('GET', f'/online-records/versions/{vid}/pdf') if False else None
    q = b.login('user.a.test'); b.open(q, f'/documents/online-records/{RID}', 9000)
    with q.expect_download(timeout=120000) as dl:
        button(q, 'Xuất PDF').click()
    path = os.path.join(HERE, 'chain', f"{S['recordNo']}-short.pdf"); dl.value.save_as(path)
    doc = fitz.open(path); text = ''.join(pg.get_text() for pg in doc)
    block = text[text.index('Approval'):] if 'Approval' in text else text
    print(block[:900])
    check('the signatures read "Electronically submitted" and "Electronically signed", short, and no marker', 'Electronically submitted' in text and text.count('Electronically signed') == 3 and '[SIGN' not in text and 'update' not in block.lower(), block[:400])
    doc[0].get_pixmap(dpi=90).save(os.path.join(ui.SHOTS, '40-pdf-chu-ky-ngan-gon.png'))
    q.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); q.wait_for_timeout(2500); snap(q, '41-tab-chu-ky-o-1-o-2')
    summary(b)
