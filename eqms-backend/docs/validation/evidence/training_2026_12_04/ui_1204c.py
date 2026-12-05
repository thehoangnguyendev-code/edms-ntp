"""DEV only (2026-12-04): Training Matrix row menu, smaller group titles, translated version texts, and the way from a department waiting for its matrix to that matrix.
One login (admin). Nothing is saved: menus are opened and closed with Escape, the draft is never saved. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
DRAFT = 'bb406d2f-d710-4562-a97d-443b5d28feb9'   # Quality Assurance, version 6 (DRAFT)
ACT = '52037b57-179f-49eb-aa2a-acfb65da407e'     # TRN/QC/26-172, Quality Control waits for its matrix
results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  [{detail}]'), flush=True)


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)

    # 1. the draft matrix: Vietnamese note, rows without the pill buttons, a menu at the end of each row
    p.goto(B + f'/training-management/matrix/{DRAFT}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    check('M1 the status sentence above the matrix is gone (owner 2026-12-05)', p.get_by_text('Phiên bản này là bản nháp').count() == 0)
    check('M2 the English draft note is gone', p.get_by_text('This version is a draft').count() == 0)
    shot(p, '760-vi-matrix-draft-note')
    check('M0 a saved draft with nothing pending shows Gửi rà soát', p.get_by_role('button', name=re.compile(r'^Gửi rà soát$')).count() >= 1)
    table = p.locator('table').first
    table.scroll_into_view_if_needed(); p.wait_for_timeout(1000)
    check('M3 no GMP / training unit pill buttons left in the title cells', table.get_by_role('button', name=re.compile(r'Đánh dấu chủ đề GMP|Đặt đơn vị đào tạo|Đổi đơn vị đào tạo')).count() == 0)
    menus = table.get_by_role('button', name=re.compile(r'Thao tác khác|More actions'))
    check('M4 each row has a ⋮ menu', menus.count() >= 1, menus.count())
    group = table.get_by_text(re.compile(r'Đào tạo chung của toàn nhà máy')).first
    size = group.evaluate('e => getComputedStyle(e).fontSize') if group.count() else ''
    check('M5 the group title is 12px like the rows', size == '12px', size)
    check('M5b no "required by QA" chip on any row', table.get_by_text(re.compile(r'QA yêu cầu|Required by QA|Bắt buộc theo QA')).count() == 0)
    check('M5c no "apply locked rows to all departments" button', p.get_by_role('button', name=re.compile(r'Áp dụng.*khoá|Apply Locked Rows', re.I)).count() == 0)
    shot(p, '761-vi-matrix-rows-with-menu')
    if menus.count():
        menus.first.click(); p.wait_for_timeout(1200)
        for label in ['Đơn vị đào tạo: HCNS', 'Đơn vị đào tạo: QA', 'Đơn vị đào tạo: Bộ phận liên quan', 'Xoá dòng']:
            check(f'M6 the row menu offers "{label}"', p.get_by_text(re.compile(re.escape(label))).count() > 0)
        check('M6d no GMP mark in the matrix menu any more (GMP training is marked on the activity, DEC-TRAINING-2026-12-05-01)', p.get_by_text(re.compile(r'chủ đề GMP')).count() == 0)
        check('M7 the QA row lock is gone from the menu (owner 2026-12-04, not in SOP.0003)', p.get_by_text(re.compile(r'Khoá cho QA|Lock for QA|Mở khoá')).count() == 0)
        item_cls = p.get_by_role('button', name='Xoá dòng').first.get_attribute('class') or ''
        check('M6b the menu uses the shared DropdownMenuItem (same look as the other tables)', 'text-slate-500' in item_cls and 'text-red' not in item_cls, item_cls)
        icons = p.evaluate("() => [...document.querySelectorAll('button')].filter(b => /Đơn vị đào tạo|Xoá dòng/.test(b.textContent)).map(b => (b.querySelector('svg')?.getAttribute('class') || '').match(/tabler-icon-[a-z-]+/)?.[0] || '')")
        check('M6c every menu item has its own icon', len(icons) >= 4 and len(set(icons)) == len(icons) and all(icons), icons)
        shot(p, '762-vi-matrix-row-menu-open')
        # a choice changes the draft on screen only; it is set back and nothing is saved
        p.get_by_text('Đơn vị đào tạo: QA (nguyên tắc chung của GMP)').first.click(); p.wait_for_timeout(1200)
        chip = table.get_by_text('QA (nguyên tắc chung của GMP)')
        check('M8 choosing a unit shows its chip on the row', chip.count() > 0)
        check('M9 the draft can now be saved (not saved)', p.get_by_role('button', name=re.compile(r'Lưu bản nháp')).first.is_enabled())
        check('M9b Gửi rà soát is hidden while a change is not saved', p.get_by_role('button', name=re.compile(r'^Gửi rà soát$')).count() == 0)
        shot(p, '768-vi-matrix-unit-chosen-not-saved')
        menus.first.click(); p.wait_for_timeout(1000)
        p.get_by_text('Đơn vị đào tạo: QA (nguyên tắc chung của GMP)').first.click(); p.wait_for_timeout(1200)
        check('M10 choosing it again takes the unit away', table.get_by_text('QA (nguyên tắc chung của GMP)').count() == 0)
        p.reload(wait_until='domcontentloaded'); p.wait_for_timeout(7000)
        check('M11 after leaving unsaved changes, the saved draft shows Gửi rà soát again', p.get_by_role('button', name=re.compile(r'^Gửi rà soát$')).count() >= 1)

    # 2. the versions: "(đang xem)" and the compare dialog title
    shown = p.get_by_text(re.compile(r'\(đang xem\)'))
    check('V1 the version shown says "(đang xem)"', shown.count() > 0)
    check('V2 no "(shown)" left', p.get_by_text('(shown)').count() == 0)
    if shown.count(): shown.first.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    shot(p, '763-vi-matrix-versions-shown')
    row_menus = p.locator('table').last.get_by_role('button', name=re.compile(r'Thao tác khác|More actions'))
    if row_menus.count() >= 4:
        row_menus.nth(3).click(); p.wait_for_timeout(1000)
        cmp = p.get_by_text(re.compile(r'So sánh với bản trước|Compare With Previous'))
        if cmp.count():
            cmp.first.click(); p.wait_for_timeout(2500)
            check('V3 the compare dialog title is in Vietnamese', p.get_by_text(re.compile(r'Thay đổi từ phiên bản \d+ sang phiên bản \d+')).count() > 0)
            shot(p, '764-vi-matrix-compare-dialog')
            p.keyboard.press('Escape'); p.wait_for_timeout(600)
        else:
            check('V3 compare action found', False)

    # 3. the activity: the department card that waits for its matrix opens the matrix
    p.goto(B + f'/training-management/activities/{ACT}', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    tab = p.get_by_role('tab', name=re.compile(r'Người Tham Gia|Participants', re.I))
    if tab.count(): tab.first.click(); p.wait_for_timeout(3000)
    link = p.get_by_role('button', name=re.compile(r'Mở Ma trận Đào tạo'))
    check('A1 only the department waiting for its matrix shows the link (1 card)', link.count() == 1, link.count())
    shot(p, '765-vi-activity-card-open-matrix')
    if link.count():
        link.first.click(); p.wait_for_timeout(7000)
        check('A2 the link opens a Training Matrix version', '/matrix/' in p.url and p.get_by_text('Chi tiết Ma trận Đào tạo').count() > 0, p.url)
        check('A3 it is the matrix of Quality Control (its QC Analyst column)', p.get_by_text('QC Analyst').count() > 0)
        shot(p, '766-vi-opened-quality-control-matrix')

    # 4. the detail of the Quality Control line offers the same button
    p.goto(B + f'/training-management/activities/{ACT}', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    tab = p.get_by_role('tab', name=re.compile(r'Người Tham Gia|Participants', re.I))
    if tab.count(): tab.first.click(); p.wait_for_timeout(3000)
    p.get_by_role('button', name=re.compile(r'^Mở$')).first.click(); p.wait_for_timeout(6000)
    check('D1 the line detail offers "Mở Ma trận Đào tạo"', p.get_by_role('button', name=re.compile(r'Mở Ma trận Đào tạo')).count() == 1)
    shot(p, '767-vi-impact-detail-open-matrix')
    ctx.close(); br.close()

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed} of {len(results)} checks passed')
