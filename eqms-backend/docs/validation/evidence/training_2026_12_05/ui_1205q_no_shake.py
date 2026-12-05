"""DEV only (2026-12-05): with every group of the matrix closed nothing may keep moving. For several window widths and scale factors: the place of the annual column head, the
size of the table and the filler are sampled every frame for 1.5 s after the last group is closed. One login per scale, nothing saved. DEVPW from the environment."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
SAMPLE = """() => new Promise(resolve => { const box = document.querySelector('table thead').closest('table').parentElement; const seen = new Set(); let frames = 0; const start = performance.now();
  const tick = now => { const th = [...box.querySelectorAll('thead th.matrix-edge-right')][0].getBoundingClientRect(); const t = box.querySelector('table');
    seen.add([Math.round(th.left * 4), Math.round(th.width * 4), t.offsetWidth, t.offsetHeight, box.querySelector('tr[data-matrix-fill] > *').style.height, box.clientWidth, box.clientHeight].join('|')); frames++;
    if (now - start < +(window.__ms || 1500)) requestAnimationFrame(tick); else resolve({ states: seen.size, some: [...seen].slice(0, 4), frames, vscroll: box.scrollHeight - box.clientHeight }); };
  requestAnimationFrame(tick); })"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True, ignore_default_args=['--hide-scrollbars'])
    for scale in (float(x) for x in os.environ.get('SCALES','1,1.25,1.1').split(',')):
        ctx = br.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=scale); p = ctx.new_page(); p.set_default_timeout(30000)
        p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
        p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
        p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
        p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(800)
        for i in (0, 1, 2): p.locator('tr[data-matrix-heading] button').nth(i).click(); p.wait_for_timeout(800)
        sizes = [(int(w), int(h)) for w, h in (x.split('x') for x in os.environ['SIZES'].split(','))] if os.environ.get('SIZES') else [(1600, 900), (1250, 950), (1920, 1000), (1366, 768), (1479, 861)]
        for width, height in sizes:
            p.set_viewport_size({'width': width, 'height': height}); p.wait_for_timeout(int(os.environ.get('WAIT', '900'))); p.evaluate('window.__ms = ' + os.environ.get('MS', '1500'))
            r = p.evaluate(SAMPLE)
            check(f'scale {scale}, {width}x{height}: still while all groups are closed', r['states'] == 1, r)
        ctx.close()
    br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
