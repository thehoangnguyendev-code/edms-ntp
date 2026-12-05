"""DEV only (2026-12-05): how long collapsing and opening a group of the Training Matrix takes (QC effective matrix, 43 rows). For each press: the time until the table has
its new number of rows and no frame is longer than 50 ms any more, the longest frame, and the time spent in long frames. CPU slowed 4x to be like an office PC.
One login (admin), nothing saved. DEVPW from the environment, never written. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
MEASURE = """() => new Promise(resolve => {
  const btn = document.querySelector('table button[aria-expanded]'); const start = performance.now(); let last = start, longest = 0, busy = 0, settled = start;
  const tick = now => { const gap = now - last; last = now; if (gap > longest) longest = gap; if (gap > 50) { busy += gap; settled = now; }
    if (now - start < 2500) requestAnimationFrame(tick); else resolve({ settled: Math.round(settled - start), longest: Math.round(longest), busy: Math.round(busy), rows: document.querySelectorAll('table tbody tr').length }); };
  btn.click(); requestAnimationFrame(tick); })"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    b = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if b.count(): b.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500)
    cdp = ctx.new_cdp_session(p); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    for i in range(4):
        print('close' if i % 2 == 0 else 'open ', p.evaluate(MEASURE)); p.wait_for_timeout(500)
    ctx.close(); br.close()
