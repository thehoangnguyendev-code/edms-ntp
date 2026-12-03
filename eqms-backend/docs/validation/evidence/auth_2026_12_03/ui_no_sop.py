"""DEV only (2026-12-03): hints without SOP citations, Document Properties > Periodic Reminders (Vietnamese). One admin login; nothing is saved."""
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
    for name, path, tab in [('800-document-properties-reminders', '/documents/administration/properties', 'Nhắc Việc Định Kỳ'), ('801-training-properties', '/settings/administration/training/properties', None)]:
        for candidate in (path, '/settings' + path):
            p.goto(B + candidate, wait_until='domcontentloaded'); p.wait_for_timeout(5000)
            if 'properties' in p.url: break
        if tab:
            t = p.get_by_role('tab', name=re.compile(tab, re.I))
            if t.count(): t.first.click(); p.wait_for_timeout(2000)
        body = p.locator('main').inner_text()
        print(name, p.url, '| SOP or APD citations on the page:', len(re.findall(r'SOP\.\d{4}|APD\.\d{4}', body)))
        p.screenshot(path=os.path.join(OUT, name + '.png'))
    br.close()
