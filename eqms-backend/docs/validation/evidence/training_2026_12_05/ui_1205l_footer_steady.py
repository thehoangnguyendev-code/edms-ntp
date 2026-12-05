"""DEV only (2026-12-05): the totals row of the matrix must not jump while a group is opened or closed. Its place on screen is sampled every frame: it may only go one way
from where it was to where it ends (or not move at all). Cases: long group in a full frame, short groups, and with the long group already closed. One login (admin),
nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
SAMPLE = """(i) => new Promise(resolve => {
  const foot = () => document.querySelector('table tfoot td'); const out = [Math.round(foot().getBoundingClientRect().top)]; const start = performance.now();
  const tick = now => { out.push(Math.round(foot().getBoundingClientRect().top)); if (now - start < 900) requestAnimationFrame(tick); else resolve(out); };
  document.querySelectorAll('tr[data-matrix-heading] button')[i].click(); requestAnimationFrame(tick); })"""
def judge(name, y):
    a, b = y[0], y[-1]; lo, hi = min(a, b) - 2, max(a, b) + 2
    steps = [q - p for p, q in zip(y, y[1:])]
    backwards = [s for s in steps if s * (1 if b >= a else -1) < -2]
    outside = [v for v in y if v < lo or v > hi]
    biggest = max((abs(s) for s in steps), default=0)
    ok = not outside and not backwards and (abs(b - a) < 60 or biggest <= abs(b - a) * 0.45)
    check(f'{name}: totals row goes from {a} to {b} without jumping', ok, {'outside': outside[:6], 'back': backwards[:6], 'biggest step': biggest, 'path': y[:40:3]})
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500)
    def press(i, name): judge(name, p.evaluate(SAMPLE, i)); p.wait_for_timeout(500)
    press(0, 'close the long group'); press(0, 'open the long group')
    press(2, 'close the last group (frame full)'); press(2, 'open the last group (frame full)')
    press(0, 'close the long group again')
    press(1, 'close a short group (table fits)'); press(1, 'open a short group (table fits)')
    press(2, 'close the last group (table fits)'); press(2, 'open the last group (table fits)')
    press(0, 'open the long group (from fitting to full)')
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
