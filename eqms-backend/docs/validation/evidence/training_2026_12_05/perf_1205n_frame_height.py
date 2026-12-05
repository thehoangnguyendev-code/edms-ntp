"""DEV only (2026-12-05): smoothness while the frame of the matrix changes height (a group opened or closed with the table shorter than the frame). Frame intervals are
recorded during the motion, CPU slowed 4x. argv[2] 'noheight' switches the height animation off in the page, to see what it costs. One login (admin), nothing saved."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]; MODE = sys.argv[2] if len(sys.argv) > 2 else ''
SAMPLE = """(i) => new Promise(resolve => { const gaps = []; const start = performance.now(); let last = start, first = 0;
  const box = document.querySelector('table thead').closest('table').parentElement; const h0 = box.offsetHeight;
  const tick = now => { gaps.push(Math.round(now - last)); last = now; if (now - start < 1100) requestAnimationFrame(tick);
    else { const run = gaps.slice(1); resolve({ from: h0, to: box.offsetHeight, firstFrame: gaps[0] + (gaps[1]||0), frames: run.length, slow: run.slice(1).filter(g => g > 25).length, worst: Math.max(...run.slice(1)) }); } };
  document.querySelectorAll('tr[data-matrix-heading] button')[i].click(); requestAnimationFrame(tick); })"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1900, 'height': 950}); p = ctx.new_page(); p.set_default_timeout(40000)
    if MODE == 'noheight':
        p.add_init_script("const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (Array.isArray(k) && k[0] && 'height' in k[0]) k = [{ opacity: 1 }, { opacity: 1 }]; return a.call(this, k, o); };")
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(1500)
    p.locator('tr[data-matrix-heading] button').first.click(); p.wait_for_timeout(1200)   # the long group stays closed: the table now fits its frame
    cdp = ctx.new_cdp_session(p); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    for i, name in [(1, 'close dept'), (1, 'open dept'), (2, 'close SOP'), (2, 'open SOP'), (0, 'open factory (34 rows)'), (0, 'close factory (34 rows)')]:
        print(f'{name:26}', p.evaluate(SAMPLE, i)); p.wait_for_timeout(700)
    ctx.close(); br.close()
