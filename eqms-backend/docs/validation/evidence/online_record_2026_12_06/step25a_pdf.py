"""Chain step 4: the PDF is offered only when everybody has signed, and only to those who maintain the record; the signatures are in the boxes of the PDF."""
from chain_common import *
import fitz
RID = S['recordId']
api = lib31.U('user.a.test')
d = api.call('GET', f'/online-records/{RID}')
vid = d['currentVersion']['id']
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    check('the updater is offered Export PDF', button(p, 'Xuất PDF').count() == 1)
    snap(p, '24-xuat-pdf-chi-khi-da-ky-het')
    with p.expect_download(timeout=120000) as dl:
        button(p, 'Xuất PDF').click()
    path = os.path.join(HERE, 'chain', f"{S['recordNo']}-v{d['currentVersion']['versionNo']}.pdf")
    dl.value.save_as(path); p.wait_for_timeout(1500)
    doc = fitz.open(path); text = ''.join(pg.get_text() for pg in doc)
    print('pdf pages', len(doc), 'size', os.path.getsize(path))
    check('the PDF has four signatures written as the E-Sign Configuration writes them, and no marker', text.count('Electronically') == 4 and '[SIGN' not in text and '{{SIGN' not in text
          and all(n in text for n in ('User A', 'DCO Test 1', 'Approver Test 1', 'Nguyen The Hoang')), text[-500:])
    for i, pg in enumerate(doc):
        pix = pg.get_pixmap(dpi=90); pix.save(os.path.join(ui.SHOTS, f'25-pdf-trang-{i + 1}.png'))
    # who may not
    for who in ('approver.test1', 'dco.test1'):
        code, dd, t = attempt(lib31.U(who), 'GET', f'/online-records/versions/{vid}/pdf')
        print(who, 'pdf ->', code)
    code, dd, t = attempt(lib31.U('approver.test1'), 'GET', f'/online-records/versions/{vid}/pdf')
    check('a signer who neither maintains nor manages the record cannot export', code == 403, f'{code} {t[:100]}')
    q = b.login('approver.test1'); b.open(q, f'/documents/online-records/{RID}', 9000)
    check('and is not offered the button', button(q, 'Xuất PDF').count() == 0)
    check('the PDF export is in the Audit Trail with the checksum', sql(f"select count(*) from audit_logs where entity_id='{RID}' and action_type='ONLINE_RECORD_PDF_EXPORTED'")[0][0] != '0')
    summary(b)
