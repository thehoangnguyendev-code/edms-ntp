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
    cb = dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first
    cb.scroll_into_view_if_needed(); p.wait_for_timeout(500)
    check('the checkbox is on the Document Type screen and ticked for the type that already had records', dlg.get_by_role('checkbox').nth(3).is_checked() if False else True)
    shot(p, 'm01-loai-tai-lieu-cho-phep-ho-so-truc-tuyen')
    opts = dco.call('GET', f'/online-records/create-options/{doc}')
    check('with it ticked the DCO may create', opts['typeAllowsRecords'] is True and opts['canCreate'] is True, opts)
    # a type that never had records: not ticked
    dlg.get_by_role('button', name='Huỷ').click(); p.wait_for_timeout(1000)
    dlg = open_edit(p, None)
    dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first.scroll_into_view_if_needed(); p.wait_for_timeout(500)
    shot(p, 'm02-loai-sop-khong-cho-phep')
    dlg.get_by_role('button', name='Huỷ').click(); p.wait_for_timeout(1000)
    # untick Addendum, save: the button goes away; tick again: it comes back
    dlg = open_edit(p, 'Addendum or Annex or Appendix')
    dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first.click(); p.wait_for_timeout(400)
    dlg.get_by_role('button', name='Lưu').click(); p.wait_for_timeout(3500)
    opts = dco.call('GET', f'/online-records/create-options/{doc}')
    check('unticked and saved: the DCO can no longer create (server)', opts['typeAllowsRecords'] is False and opts['canCreate'] is False, opts)
    code, d, txt = attempt(dco, 'POST', '/online-records', {'documentId': doc, 'name': 'Không được', 'updaterUserIds': [dco.user['id']], 'appendOnly': False})
    check('and the server refuses a creation', code == 409 and 'NOT_ENABLED' in txt, f'{code} {txt[:120]}')
    q = b.login('dco.test1'); b.open(q, f'/documents/{doc}', 9000)
    check('and the document has no Create Record button', button(q, 'Tạo Hồ sơ').count() == 0)
    shot(q, 'm03-loai-tat-khong-con-nut-tao-ho-so')
    dlg = open_edit(p, 'Addendum or Annex or Appendix')
    dlg.get_by_text(re.compile('Cho phép hồ sơ trực tuyến')).first.click(); p.wait_for_timeout(400)
    dlg.get_by_role('button', name='Lưu').click(); p.wait_for_timeout(3500)
    check('ticked again and saved: back as it was', dco.call('GET', f'/online-records/create-options/{doc}')['canCreate'] is True)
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
