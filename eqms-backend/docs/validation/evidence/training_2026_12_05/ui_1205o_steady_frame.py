"""DEV only (2026-12-05, option A): the frame of the matrix keeps its height and its totals row stays put while groups are closed and opened, one after the other and all
together; with every group open again nothing is left set. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
ST = """() => { const box = document.querySelector('table thead').closest('table').parentElement; return { h: box.offsetHeight, foot: Math.round(box.querySelector('tfoot td').getBoundingClientRect().top - box.getBoundingClientRect().top),
  min: box.style.minHeight, filler: box.querySelector('tr[data-matrix-fill] > *').style.height, rows: box.querySelectorAll('tr[data-matrix-group]').length }; }"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1000)
    start = p.evaluate(ST)
    def press(i): p.locator('tr[data-matrix-heading] button').nth(i).click(); p.wait_for_timeout(900); return p.evaluate(ST)
    seen = [press(0), press(1), press(2)]
    check('A1 closing group after group: the frame keeps its height', all(s['h'] == start['h'] for s in seen), [start['h']] + [s['h'] for s in seen])
    check('A2 and the totals row does not move', all(abs(s['foot'] - start['foot']) <= 2 for s in seen), [start['foot']] + [s['foot'] for s in seen])
    check('A3 all closed: no row left, the filler takes the room', seen[-1]['rows'] == 0 and seen[-1]['filler'] not in ('', '0px'), seen[-1])
    p.screenshot(path=os.path.join(OUT, '823-vi-matrix-all-closed-frame-kept.png')); print('shot 823')
    seen = [press(2), press(1), press(0)]
    check('A4 opening them again: height and totals unchanged', all(s['h'] == start['h'] and abs(s['foot'] - start['foot']) <= 2 for s in seen), seen)
    check('A5 every group open: nothing is left set and all rows are back', seen[-1]['min'] == '' and seen[-1]['filler'] == '' and seen[-1]['rows'] == start['rows'], seen[-1])
    check('A6 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
