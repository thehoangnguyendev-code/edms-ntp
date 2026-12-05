"""DEV only (2026-12-05): the last group of the matrix (nothing below it) closes and opens like the others: what covers it travels up (or down) over about 0.4 s instead of the
rows just vanishing. Also a group followed only by closed headings. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
# the edge of what covers the group: the first moving row after it (a later heading, or the filler), per frame
SAMPLE = """(i) => new Promise(resolve => {
  const heading = document.querySelectorAll('tr[data-matrix-heading]')[i]; const group = heading.dataset.matrixHeading;
  const cover = () => { const rows = [...document.querySelectorAll('tr[data-matrix-group="' + group + '"]')]; let n = (rows[rows.length - 1] || heading).nextElementSibling; return n; };
  const box = heading.closest('table').parentElement; const out = []; const h0 = box.offsetHeight; const start = performance.now();
  const tick = now => { const c = cover(); if (c) out.push({ t: Math.round(now - start), y: Math.round(c.getBoundingClientRect().top), tall: Math.round(c.offsetHeight), moving: c.getAnimations().length > 0 });
    if (now - start < 900) requestAnimationFrame(tick); else resolve({ out, h0, h1: box.offsetHeight, left: box.querySelectorAll('tr[data-matrix-group="' + group + '"]').length, styled: box.style.height }); };
  heading.querySelector('button').click(); requestAnimationFrame(tick); })"""
def judge(name, r, rows_after):
    f = [x for x in r['out'] if x['moving']]; ys = [x['y'] for x in f]
    travel = (max(ys) - min(ys)) if ys else 0; lasted = (f[-1]['t'] - f[0]['t']) if f else 0
    check(f'{name}: something travels over the group for about 0.4 s', len(set(ys)) >= 10 and travel > 60 and 250 <= lasted <= 700, {'positions': len(set(ys)), 'travel': travel, 'ms': lasted})
    check(f'{name}: ends with the right rows, same frame height, nothing left set', r['left'] == rows_after and r['h0'] == r['h1'] and r['styled'] == '', (r['left'], r['h0'], r['h1'], r['styled']))
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1000)
    def press(i): p.locator('tr[data-matrix-heading] button').nth(i).click(); p.wait_for_timeout(900)
    press(0); press(1)   # as in the owner's picture: only the last group open
    judge('close the last group', p.evaluate(SAMPLE, 2), 0); p.wait_for_timeout(400)
    judge('open the last group', p.evaluate(SAMPLE, 2), 7); p.wait_for_timeout(400)
    press(2); press(1)   # the department group open, followed only by a closed heading
    judge('close a short group above a closed one', p.evaluate(SAMPLE, 1), 0); p.wait_for_timeout(400)
    press(1)
    p.locator('tr[data-matrix-heading] button').nth(1).click(); p.wait_for_timeout(100); p.screenshot(path=os.path.join(OUT, '824-vi-matrix-closing-with-cover.png')); print('shot 824'); p.wait_for_timeout(900)
    check('no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
