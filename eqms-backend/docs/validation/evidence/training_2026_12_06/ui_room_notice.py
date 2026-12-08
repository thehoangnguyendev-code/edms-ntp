"""DEV only (2026-12-06): the field "people who prepare the training room" in Training Properties: search, choose, the unsaved dot. Nothing is saved. One login (admin). DEVPW from the environment."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); PW = os.environ['DEVPW']; B = 'http://localhost:3000'
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + '/settings/administration/training/properties?tab=documents', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    label = p.get_by_text('Người phụ trách chuẩn bị phòng đào tạo', exact=True).first
    label.scroll_into_view_if_needed()
    box = label.locator('xpath=ancestor::div[.//button or .//*[@role="combobox"]][1]')
    box.locator('[role=combobox], button').first.click(); p.wait_for_timeout(800)
    p.keyboard.type('uat31.head'); p.wait_for_timeout(3000)
    option = p.get_by_text(re.compile(r'UAT31|uat31', re.I)).locator('visible=true').first
    option.click(); p.wait_for_timeout(800); p.keyboard.press('Escape'); p.wait_for_timeout(800)
    p.screenshot(path=os.path.join(OUT, '901-vi-training-room-preparers.png'))
    print('chosen shown:', box.inner_text().replace('\n', ' | ')[:200]); print('page errors:', errors[:3])
    ctx.close(); br.close()
