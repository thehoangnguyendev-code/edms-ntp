"""DEV only (2026-12-04, DEC-TRAINING-2026-12-04-04): the head of Quality Assurance (uat31.head.qa, own department only) on the own draft matrix after the
QA row lock was removed. One login. Nothing is saved: the change made on screen is left by reloading. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; DRAFT = 'bb406d2f-d710-4562-a97d-443b5d28feb9'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
def shot(p, n): p.screenshot(path=os.path.join(OUT, n + '.png')); print('shot', n, flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('uat31.head.qa'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{DRAFT}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    check('U0 the head of QA sees the draft matrix', p.get_by_text('Chi tiết Ma trận Đào tạo').count() > 0)
    table = p.locator('table').first; table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    menus = table.get_by_role('button', name=re.compile(r'Thao tác khác|More actions'))
    check('U1 the head has the ⋮ menu on each row', menus.count() >= 2, menus.count())
    check('U2 no "Apply Locked Rows" button', p.get_by_role('button', name=re.compile(r'Áp dụng.*khoá|Apply Locked Rows', re.I)).count() == 0)
    menus.first.click(); p.wait_for_timeout(1000)
    check('U3 the menu has no lock item', p.get_by_text(re.compile(r'Khoá cho QA|Lock for QA|Mở khoá')).count() == 0)
    check('U4 the menu offers "Xoá dòng"', p.get_by_text('Xoá dòng').count() > 0)
    # the GMP mark and the training unit stay with Training administration (training.admin.manage), which a head of department does not hold
    # SOP.0003 section 3 / 5.3.1: the head builds the matrix, so the head sets the training unit (5.1.1); the GMP mark stays with Training administration (owner 2026-12-04)
    check('U4b on a plant-wide general topic the head is offered the 3 units (the unit follows the content, DEC-TRAINING-2026-12-05-01)', p.get_by_text(re.compile(r'Đơn vị đào tạo:')).count() == 3, p.get_by_text(re.compile(r'Đơn vị đào tạo:')).count())
    check('U4c no GMP mark in the matrix menu', p.get_by_text(re.compile(r'Đánh dấu chủ đề GMP|Không phải chủ đề GMP')).count() == 0)
    shot(p, '772-vi-head-qa-menu-with-units')
    p.get_by_text(re.compile(r'Đơn vị đào tạo: HCNS')).first.click(); p.wait_for_timeout(1000)
    check('U4d choosing HCNS on the general topic shows its chip (not saved)', table.get_by_text(re.compile(r'^HCNS')).count() > 0)
    menus.nth(1).click(); p.wait_for_timeout(1000)
    check('U4e on an SOP row the head is offered the 3 units', p.get_by_text(re.compile(r'Đơn vị đào tạo:')).count() == 3, p.get_by_text(re.compile(r'Đơn vị đào tạo:')).count())
    shot(p, '775-vi-head-qa-sop-row-three-units')
    p.get_by_text(re.compile(r'Đơn vị đào tạo: Bộ phận liên quan')).first.click(); p.wait_for_timeout(1000)
    check('U4f choosing "Bộ phận liên quan" on the SOP row shows its chip (not saved)', table.get_by_text(re.compile(r'^Bộ phận liên quan')).count() > 0)
    shot(p, '773-vi-head-qa-unit-chosen-not-saved')
    p.reload(wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    table = p.locator('table').first; table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    menus = table.get_by_role('button', name=re.compile(r'Thao tác khác|More actions'))
    menus.first.click(); p.wait_for_timeout(1000)
    shot(p, '770-vi-head-qa-row-menu-no-lock')
    p.keyboard.press('Escape'); p.wait_for_timeout(600)
    # the "all employees" cell of the first row: a button the head can press (it was disabled on a QA-locked row before)
    first = table.locator('tbody tr').filter(has=p.get_by_role('button', name=re.compile(r'Thao tác khác|More actions'))).first
    cell = first.locator('td').nth(3).locator('button, [role=checkbox], input').first
    check('U5 the "Tất cả nhân viên" cell of the row can be pressed', cell.count() == 1 and cell.is_enabled(), cell.count())
    if cell.count():
        cell.click(); p.wait_for_timeout(1200)
        check('U6 after pressing it the draft can be saved (not saved)', p.get_by_role('button', name=re.compile(r'Lưu bản nháp')).first.is_enabled())
        shot(p, '771-vi-head-qa-all-employees-changed-not-saved')
    p.reload(wait_until='domcontentloaded'); p.wait_for_timeout(1500)
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
