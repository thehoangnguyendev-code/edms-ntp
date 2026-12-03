"""DEV only (2026-12-03): the hints under the MFA setup fields take the full width of their input. One admin login; nothing is saved."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); PW = os.environ['DEVPW']; B = 'http://localhost:3000'
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + os.environ['SEC_PATH'], wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    p.get_by_role('tab', name=re.compile('Phiên|Sessions')).first.click(); p.wait_for_timeout(2000)
    for fid in ['mfaSetupCodeMinutes', 'mfaSetupMaxAttempts']:
        inp = p.locator('#' + fid); hint = inp.locator('xpath=following-sibling::p[1]')
        print(fid, 'input width', round(inp.bounding_box()['width']), '| hint width', round(hint.bounding_box()['width']))
    p.locator('#mfaSetupCodeMinutes').scroll_into_view_if_needed(); p.wait_for_timeout(500)
    box = p.locator('#mfaSetupCodeMinutes').locator('xpath=ancestor::div[contains(@class,"grid")][1]').bounding_box()
    p.screenshot(path=os.path.join(OUT, '790-mfa-setup-hints-vi.png'), clip={'x': box['x'] - 20, 'y': box['y'] - 60, 'width': box['width'] + 40, 'height': box['height'] + 140})
    br.close()
