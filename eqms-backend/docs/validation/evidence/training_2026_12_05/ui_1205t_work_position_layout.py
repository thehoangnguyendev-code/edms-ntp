"""DEV only (2026-12-05): the Work Position editor is laid out like the document detail (one card: tabs, then content, no inner frame); description and jurisdiction have a
row each; an unsaved change puts a dot on the General Information tab, also while the Audit Trail is shown. Opens the TEST position UAT-1205-163002, saves nothing.
One login (admin). DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; CODE = 'UAT-1205-163002'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
def shot(p, n): p.screenshot(path=os.path.join(OUT, n + '.png')); print('shot', n)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1100}); p = ctx.new_page(); p.set_default_timeout(25000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + '/settings/administration/training/job-roles', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    search = p.get_by_placeholder(re.compile(r'Tìm mã|Search code', re.I)).locator('visible=true').first
    search.fill(CODE); p.wait_for_function('() => document.querySelectorAll("table tbody tr").length === 1', timeout=15000)
    row = p.locator('table tbody tr').filter(has_text=CODE).first; row.locator('button').last.click(); p.wait_for_timeout(800)
    p.get_by_text(re.compile(r'^(Chỉnh sửa Vị trí Công việc|Edit Work Position)$')).last.click(); p.wait_for_timeout(3500)
    tab = p.get_by_role('tab', name=re.compile(r'Thông Tin Chung|General Information', re.I)).first
    audit = p.get_by_role('tab', name=re.compile(r'Nhật Ký Kiểm Toán|Audit Trail', re.I)).first
    dot = lambda: tab.locator('[aria-label="Chưa lưu"], [title="Chưa lưu"]').count() + tab.get_by_text('Chưa lưu').count()
    areas = p.locator('textarea').locator('visible=true')
    a, b = areas.nth(0).bounding_box(), areas.nth(1).bounding_box()
    card = p.locator('div.rounded-xl.shadow-sm').filter(has=tab).last.bounding_box()
    check('L1 description and jurisdiction are on two rows, each the width of the card', b['y'] > a['y'] + a['height'] and a['width'] > card['width'] * 0.9 and b['width'] > card['width'] * 0.9, (a, b, card))
    framed = p.evaluate("() => [...document.querySelector('textarea').closest('div.shadow-sm').querySelectorAll('div')].filter(d => /rounded-xl/.test(d.className) && /border/.test(d.className)).length")
    check('L2 no inner frame inside the card', framed == 0, framed)
    check('L3 no dot while nothing is changed', dot() == 0, tab.inner_html()[:300])
    shot(p, '833-vi-work-position-layout')
    areas.nth(1).fill('Quyền hạn thử, không lưu'); p.wait_for_timeout(600)
    check('L4 a change that is not saved puts a dot on the tab', dot() >= 1, tab.inner_html()[:400])
    audit.click(); p.wait_for_timeout(3000)
    check('L5 the dot stays while the Audit Trail is shown', dot() >= 1)
    shot(p, '834-vi-work-position-unsaved-dot')
    tab.click(); p.wait_for_timeout(1200)
    check('L6 coming back, the typed text is still there', p.locator('textarea').locator('visible=true').nth(1).input_value() == 'Quyền hạn thử, không lưu')
    p.locator('textarea').locator('visible=true').nth(1).fill(''); p.wait_for_timeout(600)
    check('L7 taking the change back removes the dot', dot() == 0)
    check('L8 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
