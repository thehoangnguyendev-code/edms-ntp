"""Chain step 2a: the DCO (dco.test1) creates the record from the Effective document and opens the signature setup: a copy of the file in the editor."""
from chain_common import *
api = lib31.U('dco.test1')
with Browser() as b:
    p = b.login('dco.test1')
    if not S.get('recordId'):
        b.open(p, f"/documents/{S['documentId']}", 9000)
        p.get_by_role('tab', name=re.compile('Cách sử dụng tài liệu', re.I)).click(); p.wait_for_timeout(2000)
        snap(p, '03-dco-thay-nut-tao-ho-so')
        button(p, 'Tạo Hồ sơ').click(); p.wait_for_timeout(1000)
        p.get_by_role('dialog').locator('visible=true').last.get_by_role('button', name=re.compile(r'^Tạo( mới)?$')).click(); p.wait_for_timeout(8000)
        rec = api.call('GET', f"/online-records/settings/{S['documentId']}")['records']
        check('the DCO created the record', len(rec) == 1, rec)
        keep(recordId=rec[0]['id'], recordNo=rec[0]['recordNo'])
    b.open(p, f"/documents/online-records/{S['recordId']}", 9000); snap(p, '04-ho-so-truoc-khi-thiet-lap-chu-ky')
    d = api.call('GET', f"/online-records/{S['recordId']}")
    check('the DCO may set up signatures; a record without a chain', d['capabilities']['setUpSignatures'] is True and d['chain']['status'] == 'NONE', d['capabilities'])
    check('the button is on the screen', button(p, 'Thiết lập Chữ ký').count() == 1)
    with p.context.expect_page() as popup:
        button(p, 'Thiết lập Chữ ký').click()
    e = popup.value; e.set_default_timeout(60000); e.wait_for_load_state('domcontentloaded')
    frame = e.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); e.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); e.wait_for_timeout(800)
    snap(e, '05-trinh-soan-thao-thiet-lap-chu-ky')
    d = api.call('GET', f"/online-records/{S['recordId']}")
    check('a setup version is open, the chain is in setup', d['chain']['status'] == 'SETUP' and d['workingVersion']['kind'] == 'SETUP', d['chain'])
    keep(setupVersionId=d['workingVersion']['id'])
    summary(b)
