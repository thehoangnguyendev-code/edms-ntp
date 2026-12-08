"""Open items of the one-by-one run: the Document Type checkbox on the screen (it switches the button Create Record on and off), and the older records after V937."""
import os
from chain_common import *
adm = lib31.U('admin'); dco = lib31.U('dco.test1')
doc = S['documentId']
def shot(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png'), full_page=True); print('shot', name, flush=True)
def open_edit(p, type_name):
    b_row = p.locator('tbody tr').filter(has_not_text='Addendum').first if type_name is None else p.locator('tr', has_text=type_name).first
    b_row.locator('button').last.click(); p.wait_for_timeout(800)
    p.get_by_text(re.compile('Chỉnh sửa Loại')).first.click(); p.wait_for_timeout(1500)
    return p.get_by_role('dialog').locator('visible=true').last
with Browser() as b:
    p = b.login('admin')
    b.open(p, '/documents/administration/document-types', 8000)
    dlg = open_edit(p, 'Addendum or Annex or Appendix')
    dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first.scroll_into_view_if_needed(); p.wait_for_timeout(400)
    shot(p, 'm03b-loai-dang-tat-truoc-khi-bat-lai')
    dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first.click(); p.wait_for_timeout(400)
    dlg.get_by_role('button', name='Lưu').click(); p.wait_for_timeout(3500)
    check('ticked again and saved: back as it was, the DCO may create', dco.call('GET', f'/online-records/create-options/{doc}')['canCreate'] is True)
    # the older records
    lst = adm.call('GET', '/online-records?limit=100&page=1')['data']
    for no in ('APD.2375-R01', 'APD.2377-R01', 'APD.2378-R01', 'APD.2379-R01'):
        r = [x for x in lst if x['recordNo'] == no]
        if not r: print(no, 'not in the list'); continue
        d = adm.call('GET', f"/online-records/{r[0]['id']}")
        print(no, 'stopped', d['stopped'], 'chain', d['chain']['status'], 'approver', d['approverName'], 'updaters', [m['fullName'] for m in d['maintainerList']], 'versions', len(d['versions']), 'working', (d['workingVersion'] or {}).get('status'))
        check(f'{no} opens, keeps its people and its history after V937', len(d['maintainerList']) >= 1 and len(d['versions']) >= 1, d['maintainerList'])
    b.open(p, '/documents/online-records', 9000); p.wait_for_timeout(2500); shot(p, 'm04-danh-sach-ho-so-cu-sau-v937')
    old = [x for x in lst if x['recordNo'] == 'APD.2375-R01']
    if old:
        b.open(p, f"/documents/online-records/{old[0]['id']}", 9000); shot(p, 'm05-ho-so-apd-2375-sau-v937')
    summary(b)
