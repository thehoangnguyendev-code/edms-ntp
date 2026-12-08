"""Step 2: the draft revision is made (API); on the document page admin chooses "One record", who updates and who approves (screen)."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')

api = lib31.U('admin')
if not STATE.get('revisionId'):
    rev = api.call('POST', f"/documents/{STATE['documentId']}/revisions", {})
    save_state(revisionId=rev['id'])

with Browser() as b:
    p = b.login('admin')
    b.open(p, f"/documents/all/edit/{STATE['documentId']}", 9000)
    panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]')
    panel.wait_for(); panel.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    check('the panel "how the document is used" is on the draft', panel.count() == 1)
    shot(p, '01-cach-su-dung-mac-dinh-chi-doc')
    panel.get_by_text('Một hồ sơ duy nhất', exact=True).click(); p.wait_for_timeout(600)
    # who updates (several) and who approves (one)
    multi = panel.get_by_text('Người cập nhật hồ sơ', exact=True).locator('xpath=ancestor::div[.//button or .//*[@role="combobox"]][1]')
    multi.locator('[role=combobox], button').first.click(); p.wait_for_timeout(600)
    p.keyboard.type('admin'); p.wait_for_timeout(2500)
    p.get_by_role('option').filter(has_text=re.compile('admin|Nguyen The Hoang', re.I)).first.click() if p.get_by_role('option').count() else p.get_by_text(re.compile('Nguyen The Hoang')).last.click()
    p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(500)
    single = panel.get_by_text('Người phê duyệt mỗi lần cập nhật', exact=True).locator('xpath=ancestor::div[.//button or .//*[@role="combobox"]][1]')
    single.locator('[role=combobox], button').first.click(); p.wait_for_timeout(600)
    p.keyboard.type('approver.test1'); p.wait_for_timeout(2500)
    options = p.get_by_role('option')
    (options.first if options.count() else p.get_by_text(re.compile('approver', re.I)).last).click()
    p.wait_for_timeout(800)
    panel.scroll_into_view_if_needed()
    shot(p, '02-chon-mot-ho-so-nguoi-cap-nhat-nguoi-duyet')
    button(p, 'Lưu Cách sử dụng').click(); p.wait_for_timeout(3000)
    shot(p, '03-da-luu-cach-su-dung')
    saved = api.call('GET', f"/online-records/settings/{STATE['documentId']}")
    check('saved: one record, one maintainer, an approver', saved['mode'] == 'SINGLE' and len(saved['maintainers']) == 1 and saved['approver'], saved)
    check('no record can be created while the document is a draft', saved['canCreate'] is False, saved)
    print('maintainer', [m['fullName'] for m in saved['maintainers']], 'approver', saved['approver']['fullName'])
    summary(b)
