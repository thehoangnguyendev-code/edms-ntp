"""Step 9 (screen): "How the document is used" is a tab; the screen's own Save saves it (draft document, put back to Read only at the end); it is there on the new-document screen; it is locked once Effective."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

api = lib31.U('admin')
draft = sql("select d.id, d.document_number from documents d where exists (select 1 from document_revisions r where r.document_id=d.id and r.status_code='DRAFT') and not exists (select 1 from online_record_settings s where s.document_id=d.id) order by d.created_at desc limit 1")[0]
people = sql("select id, full_name, employee_code from app_users where username in ('admin','approver.test1') order by username")
print(draft, people)
TAB = re.compile('Cách sử dụng tài liệu', re.I)


def pick(p, panel, label, search):
    panel.get_by_role('combobox').nth(label).click(); p.wait_for_timeout(800)
    p.locator('input[placeholder]:visible').last.fill(search); p.wait_for_timeout(2500)
    p.get_by_role('option', name=re.compile(re.escape(search))).first.click(); p.wait_for_timeout(600); p.keyboard.press('Escape'); p.wait_for_timeout(500)


with Browser() as b:
    p = b.login('admin')
    b.open(p, '/documents/all/new', 9000)
    check('the new-document screen has the tab', p.get_by_role('tab', name=TAB).count() == 1, p.url)
    if p.get_by_role('tab', name=TAB).count():
        p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(1200); shot(p, '36-man-tao-moi-co-tab')
    b.open(p, f'/documents/{draft[0]}', 10000)
    p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(2500)
    panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]')
    check('no Save of its own and no screen Save before a change', panel.get_by_role('button', name=re.compile('Lưu')).count() == 0 and button(p, 'Lưu').count() == 0)
    panel.locator('input[type=radio]').nth(1).check(); p.wait_for_timeout(600)
    check('the screen Save appears with the change', button(p, 'Lưu').count() == 1)
    button(p, 'Lưu').click(); p.wait_for_timeout(1500)
    check('incomplete choice is refused with the reason', panel.get_by_text('Chọn người cập nhật', exact=False).count() >= 1, panel.inner_text())
    pick(p, panel, 0, people[0][2])
    pick(p, panel, 1, people[1][2])
    shot(p, '37-tab-cach-su-dung-va-nut-luu-chung')
    button(p, 'Lưu').click(); p.wait_for_timeout(5000)
    saved = api.call('GET', f'/online-records/settings/{draft[0]}')
    check('saved by the screen Save', saved['mode'] == 'SINGLE' and saved['approver'] and len(saved['maintainers']) == 1, saved)
    shot(p, '38-da-luu')
    api.call('PUT', f'/online-records/settings/{draft[0]}', {'mode': 'NONE', 'approverUserId': None, 'maintainerUserIds': [], 'appendOnly': False})

    b.open(p, f"/documents/{STATE['documentId']}", 10000)
    p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(1500)
    panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]')
    check('locked once Effective', panel.get_by_text('Đã khoá', exact=False).count() == 1 and panel.locator('input[type=radio]:enabled').count() == 0 and button(p, 'Lưu').count() == 0)
    shot(p, '39-tai-lieu-hieu-luc-da-khoa')
    summary(b)
