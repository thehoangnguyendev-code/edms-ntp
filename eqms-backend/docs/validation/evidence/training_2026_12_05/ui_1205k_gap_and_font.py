"""DEV only (2026-12-05): no gap between the head of the matrix and the stuck group heading, also after the window changes width (the head changes height); the row numbers are
drawn like the other text. One login (admin), nothing saved. DEVPW from the environment. argv[1]: version id."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; V = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
GAP = """() => { const head = document.querySelector('table thead'); const box = head.closest('table').parentElement; box.scrollTop = 300;
  const bottom = Math.max(...[...head.querySelectorAll('th')].map(c => c.getBoundingClientRect().bottom));
  return { head: Math.round(bottom - head.getBoundingClientRect().top), gap: +(document.querySelector('tr[data-matrix-heading] > *').getBoundingClientRect().top - bottom).toFixed(2) }; }"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1150, 'height': 950}, device_scale_factor=float(os.environ.get('DSF', '1'))); p = ctx.new_page(); p.set_default_timeout(30000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    heads = []
    for width in (1150, 1900, 2300, 1300):
        p.set_viewport_size({'width': width, 'height': 950}); p.wait_for_timeout(900)
        r = p.evaluate(GAP); p.wait_for_timeout(300); r = p.evaluate(GAP); heads.append(r['head'])
        check(f'G1 width {width}: the stuck heading touches the head (no gap)', -2 <= r['gap'] <= 0, r)
    print('  head heights seen:', heads)
    # the head changes height after it was measured (a font that arrives late, a name that wraps differently): taller, then back
    p.set_viewport_size({'width': 1900, 'height': 950}); p.wait_for_timeout(900)
    grow = "(h) => { const s = document.querySelectorAll('table thead tr:nth-child(2) th span'); s[0].style.display = 'block'; s[0].style.minHeight = h; }"
    for height in ('90px', '0px', '70px', '0px'):
        p.evaluate(grow, height); p.wait_for_timeout(500); r = p.evaluate(GAP); p.wait_for_timeout(200); r = p.evaluate(GAP)
        check(f'G2 head content {height}: still no gap and not covered', -2 <= r['gap'] <= 0, r)
    p.set_viewport_size({'width': 1900, 'height': 950}); p.wait_for_timeout(900)
    p.locator('table').first.scroll_into_view_if_needed(); p.wait_for_timeout(500)
    css = p.evaluate("() => ({ stt: getComputedStyle(document.querySelector('tr[data-table-row] td')).fontVariantNumeric, mono: (() => { const e = document.createElement('span'); e.className = 'font-mono'; document.body.appendChild(e); const f = getComputedStyle(e).fontFamily; e.remove(); return f; })(), body: getComputedStyle(document.body).fontFamily })")
    p.wait_for_timeout(600)
    css = p.evaluate("() => { const e = document.createElement('span'); e.className = 'font-mono'; e.textContent = '1'; document.body.appendChild(e); return new Promise(r => setTimeout(() => { const out = { stt: getComputedStyle(document.querySelector('tr[data-table-row] td')).fontVariantNumeric, mono: getComputedStyle(e).fontFamily, body: getComputedStyle(document.body).fontFamily }; e.remove(); r(out); }, 400)); }")
    check('F1 the row number is drawn with the normal figures of the system font', css['stt'] == 'normal', css)
    check('F2 text marked "mono" uses the system font too', css['mono'] == css['body'], css)
    # what is actually painted in the 8px under the head: only the heading, never a data row
    p.evaluate("document.querySelector('table thead').closest('table').parentElement.scrollTop = 317"); p.wait_for_timeout(500)
    hit = p.evaluate("""() => { const head = document.querySelector('table thead'); const bottom = Math.max(...[...head.querySelectorAll('th')].map(c => c.getBoundingClientRect().bottom)); const box = head.closest('table').parentElement.getBoundingClientRect(); const seen = new Set();
      for (let x = box.left + 20; x < box.right - 20; x += 90) for (let y = bottom - 0.5; y < bottom + 8; y += 0.5) { const e = document.elementFromPoint(x, y); const tr = e && e.closest('tr'); seen.add(!tr ? 'none' : tr.closest('thead') ? 'head' : tr.dataset.matrixHeading ? 'heading' : 'DATA ROW'); } return [...seen]; }""")
    check('G3 nothing but the head and the heading is painted where they meet', 'DATA ROW' not in hit, hit)
    box = p.evaluate("() => { const r = document.querySelector('table thead').getBoundingClientRect(); return { x: r.left, y: r.bottom - 30 }; }")
    p.screenshot(path=os.path.join(OUT, '817-vi-matrix-head-meets-heading.png'), clip={'x': box['x'], 'y': box['y'], 'width': 900, 'height': 80}); print('shot 817')
    p.screenshot(path=os.path.join(OUT, '816-vi-matrix-no-gap-same-font.png')); print('shot 816')
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
