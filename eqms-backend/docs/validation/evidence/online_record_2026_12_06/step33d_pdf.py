"""Final run, part d: when everybody has signed, Export PDF is offered; the PDF has the four signatures as the E-Sign Configuration writes them and no marker."""
import os
from chain_common import *
import fitz
RID = S['recordId']
api = lib31.U('user.a.test')
d = api.call('GET', f'/online-records/{RID}')
vid = d['currentVersion']['id']
with Browser() as b:
    p = b.login('user.a.test')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    check('Export PDF is offered now that everybody has signed', button(p, 'Xuất PDF').count() == 1)
    p.screenshot(path=os.path.join(ui.SHOTS, 'k14-xuat-pdf-khi-da-ky-het.png'), full_page=True); print('shot k14', flush=True)
    with p.expect_download(timeout=120000) as dl:
        button(p, 'Xuất PDF').click()
    path = os.path.join(HERE, 'chain', f"{S['recordNo']}-v{d['currentVersion']['versionNo']}.pdf")
    dl.value.save_as(path); p.wait_for_timeout(1500)
    doc = fitz.open(path); text = ''.join(pg.get_text() for pg in doc)
    check('the PDF has four signatures, no marker, and the typed row', text.count('Electronically') == 4 and '[SIGN' not in text and '{{SIGN' not in text and 'EQMS-001' in text
          and all(n in text for n in ('DCO Test 1', 'Approver Test 1', 'User C', 'Nguyen The Hoang')), text[-400:])
    print(text[-420:].replace('\n', ' | '))
    for i, pg in enumerate(doc):
        pg.get_pixmap(dpi=90).save(os.path.join(ui.SHOTS, f'k15-pdf-trang-{i + 1}.png'))
    code, dd, t = attempt(lib31.U('approver.test1'), 'GET', f'/online-records/versions/{vid}/pdf')
    check('a signer who neither updates nor manages cannot export', code == 403, f'{code} {t[:100]}')
    summary(b)
