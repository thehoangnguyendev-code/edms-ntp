"""DEV only (2026-12-05): the "Rows required of the Work Position" row has a line above it, with the groups open and closed. Nothing is saved. One login (admin). DEVPW from the environment."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); PW = os.environ['DEVPW']; B = 'http://localhost:3000'
V = 'bb406d2f-d710-4562-a97d-443b5d28feb9'
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    box = p.locator('table').first.locator('xpath=..')
    box.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    def clip(name):
        f = p.locator('tfoot').first.bounding_box()
        p.screenshot(path=os.path.join(OUT, name + '.png'), clip={'x': f['x'], 'y': f['y'] - 90, 'width': min(f['width'], 1200), 'height': f['height'] + 96}); print('shot', name)
    clip('839-vi-matrix-footer-line-open')
    heads = p.locator('tr[data-matrix-heading] button')
    for i in range(heads.count()): heads.nth(i).click(); p.wait_for_timeout(900)
    clip('840-vi-matrix-footer-line-closed')
    ctx.close(); br.close()
