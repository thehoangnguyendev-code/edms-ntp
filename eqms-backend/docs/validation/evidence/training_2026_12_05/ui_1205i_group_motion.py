"""DEV only (2026-12-05): a group of the matrix opens and closes over about 0.4 s (like the other expandable rows), smoothly. For the factory group (34 rows): the position of
the next heading is sampled every frame, with the longest frame; screenshots half way. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
SAMPLE = """() => new Promise(resolve => {
  const headings = () => [...document.querySelectorAll('tr[data-matrix-heading]')]; const frames = []; const start = performance.now(); let last = start;
  const tick = now => { const h = headings()[1]; const box = h.closest('table').parentElement.getBoundingClientRect(); const y = h.getBoundingClientRect().top; frames.push({ t: Math.round(now - start), y: Math.round(y), seen: y >= box.top && y < box.bottom - 4, gap: Math.round(now - last) }); last = now;
    if (now - start < 900) requestAnimationFrame(tick); else resolve({ frames, rows: document.querySelectorAll('table tbody tr').length, leftover: [...document.querySelectorAll('table tr')].filter(r => r.style.zIndex || r.getAnimations().length).length }); };
  headings()[0].querySelector('button').click(); requestAnimationFrame(tick); })"""
def judge(name, r, rows_expected):
    f = r['frames']; ys = [x['y'] for x in f]; end = ys[-1]; start = f[1]['y']
    moving = [x['t'] for x in f if abs(x['y'] - end) > 2]
    # from the first frame that differs from the state before the press: drawing the rows of an opened group comes before the motion
    begun = next((x['t'] for i, x in enumerate(f) if i and x['y'] != f[0]['y']), 0)
    lasted = (max(moving) - begun) if moving else 0
    print(f'  {name}: starts {begun} ms after the press')
    distinct = len({y for y in ys}); longest = max(x['gap'] for x in f[2:])
    print(f'  {name}: motion {lasted} ms, {distinct} different positions, longest frame after the first {longest} ms')
    check(f'{name}: the rows below slide over about 0.4 s through many positions', 280 <= lasted <= 650 and distinct >= 10, (lasted, distinct))
    inview = len({x['y'] for x in f if x['seen']})
    check(f'{name}: the sliding is seen inside the frame (many positions of the next heading are in view)', inview >= 8, inview)
    check(f'{name}: ends with the right rows and no leftover style or animation', r['rows'] == rows_expected and r['leftover'] == 0, (r['rows'], r['leftover']))
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    b = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if b.count(): b.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500)
    total = p.locator('table tbody tr').count()
    judge('close', p.evaluate(SAMPLE), total - 34); p.wait_for_timeout(400)
    judge('open', p.evaluate(SAMPLE), total); p.wait_for_timeout(400)
    p.locator('tr[data-matrix-heading] button').first.click(); p.wait_for_timeout(150); p.screenshot(path=os.path.join(OUT, '812-vi-matrix-group-closing.png')); print('shot 812')
    p.wait_for_timeout(800); p.locator('tr[data-matrix-heading] button').first.click(); p.wait_for_timeout(230); p.screenshot(path=os.path.join(OUT, '813-vi-matrix-group-opening.png')); print('shot 813')
    p.wait_for_timeout(700)
    check('no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
