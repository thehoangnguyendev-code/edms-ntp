"""DEV only (2026-12-05): the heading of a group of the matrix stays under the head of the table while scrolling inside the frame; the next heading takes its place; closing a
stuck group brings the person to its heading. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
# what is on top right under the head of the table, and the box state
AT = """() => { const head = document.querySelector('table thead'); const box = head.closest('table').parentElement; const h = head.getBoundingClientRect(); const b = box.getBoundingClientRect();
  const pick = x => { const e = document.elementFromPoint(x, h.bottom + 12); const tr = e && e.closest('tr'); return tr ? (tr.dataset.matrixHeading || ('row of ' + tr.dataset.matrixGroup)) : null; };
  return { left: pick(b.left + 60), middle: pick(b.left + b.width / 2), right: pick(b.right - 60), top: Math.round(box.scrollTop), gap: [...document.querySelectorAll('tr[data-matrix-heading] > *')].map(c => Math.round(c.getBoundingClientRect().top - h.bottom)) }; }"""
SCROLL = "(y) => { const box = document.querySelector('table thead').closest('table').parentElement; box.scrollTop = y; }"
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    b = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if b.count(): b.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500)
    p.evaluate(SCROLL, 500); p.wait_for_timeout(500); a = p.evaluate(AT)
    check('K1 scrolled inside the factory group: its heading is on top under the head, across the whole width', a['left'] == a['middle'] == a['right'] == 'FACTORY_GENERAL', a)
    p.screenshot(path=os.path.join(OUT, '814-vi-matrix-sticky-factory-heading.png')); print('shot 814')
    # at 1000px the rows after the first group are shorter than the frame; a lower window lets the later headings reach the top
    p.set_viewport_size({'width': 1600, 'height': 620}); p.wait_for_timeout(800)
    p.evaluate(SCROLL, 100000); p.wait_for_timeout(500); end = p.evaluate(AT)
    check('K2 further down a later heading has taken its place', end['left'] in ('DEPARTMENT_GENERAL', 'SOP') and end['left'] == end['right'], end)
    p.screenshot(path=os.path.join(OUT, '815-vi-matrix-sticky-next-heading.png')); print('shot 815')
    p.set_viewport_size({'width': 1600, 'height': 1000}); p.wait_for_timeout(800)
    p.evaluate(SCROLL, 600); p.wait_for_timeout(500)
    p.locator('tr[data-matrix-heading="FACTORY_GENERAL"] button').click(); p.wait_for_timeout(1000); c = p.evaluate(AT)
    check('K3 closing the stuck group brings the person to its heading, the next group follows', c['middle'] == 'FACTORY_GENERAL' and c['top'] <= 1 and 0 <= c['gap'][1] <= 60, c)
    p.locator('tr[data-matrix-heading="FACTORY_GENERAL"] button').click(); p.wait_for_timeout(1000)
    p.evaluate(SCROLL, 500); p.wait_for_timeout(300); d = p.evaluate(AT)
    check('K4 opened again it sticks as before', d['middle'] == 'FACTORY_GENERAL', d)
    check('K5 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
