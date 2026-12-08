"""Step 10 (screen): a new document created with "How the document is used" chosen before it exists; Next Step saves both."""
from ui import *   # noqa: F401,F403
import lib31, time
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')

api = lib31.U('admin')
TAB = re.compile('Cách sử dụng tài liệu', re.I)
with Browser() as b:
    p = b.login('admin')
    b.open(p, '/documents/all/new', 10000)
    combo = lambda n: p.get_by_role('combobox').locator('visible=true').nth(n)
    def choose(n, text=None):
        combo(n).click(); p.wait_for_timeout(1800)
        options = p.get_by_role('option', name=re.compile(text)) if text else p.get_by_role('option')
        options.locator('visible=true').first.click(); p.wait_for_timeout(1500)
    field = lambda n: p.locator('main input:visible, main textarea:visible').nth(n)
    choose(0, 'Nguyen The Hoang'); choose(2, 'Quality'); choose(3, 'Quality'); choose(4, 'Standard Operating');
    name = 'Thử Cách sử dụng khi tạo mới ' + time.strftime('%H%M%S')
    field(3).fill(name); field(7).fill('36'); field(8).fill('30'); field(12).fill('Tài liệu thử trên DEV')
    print([(i, el.input_value()[:30], el.is_editable()) for i, el in enumerate(p.locator('main input:visible, main textarea:visible').all())])
    p.get_by_role('tab', name=re.compile('Danh Sách Phân Phối', re.I)).click(); p.wait_for_timeout(2500)
    p.get_by_text('Quality Control', exact=True).locator('visible=true').last.click(); p.wait_for_timeout(1200)
    if button(p, 'Bước tiếp theo').is_disabled(): p.locator('[role=checkbox]:visible, main input[type=checkbox]').nth(6).click(force=True); p.wait_for_timeout(1200)
    p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(1500)
    panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]')
    panel.locator('input[type=radio]').nth(1).check(); p.wait_for_timeout(500)
    for n, who in ((0, 'NTP.0001'), (1, 'TEST-APPR-01')):
        panel.get_by_role('combobox').nth(n).click(); p.wait_for_timeout(800)
        p.locator('input[placeholder]:visible').last.fill(who); p.wait_for_timeout(2500)
        p.get_by_role('option', name=re.compile(re.escape(who))).first.click(); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    shot(p, '40-tao-moi-chon-cach-su-dung')
    button(p, 'Bước tiếp theo').click(); p.wait_for_timeout(1500)
    p.get_by_role('dialog').locator('visible=true').last.locator('button:visible').last.click(); p.wait_for_timeout(9000)
    row = lib31.sql(f"select d.id, d.document_number, s.mode, u.employee_code from documents d left join online_record_settings s on s.document_id=d.id left join app_users u on u.id=s.approver_user_id where d.document_name='{name}'")
    print(row)
    check('the document is created and the choice saved with it', len(row) == 1 and row[0][2] == 'SINGLE' and row[0][3] == 'TEST-APPR-01', row)
    check('the tab still shows the saved choice, nothing marked unsaved', panel.locator('input[type=radio]').nth(1).is_checked() if panel.count() else True)
    p.get_by_role('tab', name=TAB).click(); p.wait_for_timeout(2000)
    check('after creation the choice is still there', panel.locator('input[type=radio]').nth(1).is_checked())
    shot(p, '41-sau-khi-tao-van-giu')
    summary(b)
