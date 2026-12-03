"""DEV only: adds the 6 sign-in slides through Configuration > General > Sign-In Screen as the admin would, then saves. One login (admin).
DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
D = r'D:\edms-project\docs\branding\login-slides'
SL = json.load(open(os.path.join(HERE, 'slides2.json'), encoding='utf-8'))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/settings/configuration/general', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    p.get_by_text(re.compile(r'^\s*(Sign-In Screen|Màn hình đăng nhập)\s*$', re.I)).first.click(); p.wait_for_timeout(2000)
    p.screenshot(path=os.path.join(HERE, 'before-add.png'))
    lay = p.locator('button:has-text("Classic")').first
    if lay.count():
        lay.click(); p.wait_for_timeout(800)
        p.get_by_text(re.compile(r'Split with product panel', re.I)).last.click(); p.wait_for_timeout(1500)
        print('layout set to Split', flush=True)
    existing = p.locator('input[id^=login-slide-title-]').count()
    print('slides before:', existing)
    if existing:
        print('slides already there: stop, nothing changed'); br.close(); sys.exit(1)
    for i, s in enumerate(SL):
        f = os.path.join(D, f"slide-{i + 1}-{s['file']}.jpg")
        p.locator('input[type=file][accept="image/png,image/jpeg,image/webp"]').first.set_input_files(f)
        p.locator('input[id^=login-slide-title-]').nth(i).wait_for(); p.wait_for_timeout(600)
        p.locator('input[id^=login-slide-title-]').nth(i).fill(s['title'])
        p.locator('textarea[id^=login-slide-subtitle-]').nth(i).fill(s['subtitle'])
        print('added', i + 1, flush=True)
    p.get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).first.click(); p.wait_for_timeout(1500)
    dlg = p.get_by_role('dialog')
    dlg.get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).last.click(); p.wait_for_timeout(5000)
    p.screenshot(path=os.path.join(HERE, 'after-save.png'))
    br.close()
