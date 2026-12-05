"""DEV only (2026-12-05): the pinned columns of the matrix show no shade while nothing is under them, and a shade only on the side where cells are under them once scrolled
sideways. A narrower window gives sideways scrolling. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
STATE = """() => { const box = document.querySelector('table thead').closest('table').parentElement; const o = (sel, pseudo) => [...new Set([...box.querySelectorAll(sel)].map(e => getComputedStyle(e, pseudo).opacity))];
  return { left: o('.matrix-edge-left', '::after'), right: o('.matrix-edge-right', '::before'), shadows: [...box.querySelectorAll('td, th')].filter(c => /6px 0px 8px/.test(getComputedStyle(c).boxShadow)).length,
           max: box.scrollWidth - box.clientWidth, n: box.querySelectorAll('.matrix-edge-left').length }; }"""
MOVE = "(f) => { const box = document.querySelector('table thead').closest('table').parentElement; box.scrollLeft = (box.scrollWidth - box.clientWidth) * f; }"
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1250, 'height': 950}); p = ctx.new_page(); p.set_default_timeout(30000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1000)
    def at(f): p.evaluate(MOVE, f); p.wait_for_timeout(600); return p.evaluate(STATE)
    s = at(0)
    check('S0 the matrix scrolls sideways at this width and the old shadow is gone', s['max'] > 50 and s['shadows'] == 0 and s['n'] > 3, s)
    check('S1 at the start: no shade on the left edge, shade before the annual column (cells are under it)', s['left'] == ['0'] and s['right'] == ['1'], s)
    p.screenshot(path=os.path.join(OUT, '820-vi-matrix-edge-at-start.png')); print('shot 820')
    s = at(0.5); check('S2 in the middle: both edges shaded', s['left'] == ['1'] and s['right'] == ['1'], s)
    p.screenshot(path=os.path.join(OUT, '821-vi-matrix-edge-scrolled.png')); print('shot 821')
    s = at(1); check('S3 at the end: shade only after the pinned title column', s['left'] == ['1'] and s['right'] == ['0'], s)
    p.set_viewport_size({'width': 2300, 'height': 950}); p.wait_for_timeout(1000); s = at(0)
    check('S4 wide window with nothing to scroll: no shade at all', s['max'] <= 1 and s['left'] == ['0'] and s['right'] == ['0'], s)
    p.screenshot(path=os.path.join(OUT, '822-vi-matrix-edge-nothing-to-scroll.png')); print('shot 822')
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
