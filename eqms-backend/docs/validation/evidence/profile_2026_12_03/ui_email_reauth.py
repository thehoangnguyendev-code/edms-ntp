"""DEV only (2026-12-03): the e-mail confirmation dialog of Personal Information (dco.test1, one login, Vietnamese).
One wrong password is tried to show the refusal; nothing is saved. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
shot = lambda p, name: (p.screenshot(path=os.path.join(OUT, name + '.png')), print('shot', name, flush=True))

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3500)
    p.locator('input[name=username]').fill('dco.test1'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/profile', wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    p.locator('button[title="Edit email"]').click(); p.wait_for_timeout(500)
    p.get_by_placeholder(re.compile('Enter email|Nhập email')).fill('dco.test1.new@example.local')
    p.get_by_role('button', name=re.compile('^(Lưu|Save)$')).first.click(); p.wait_for_timeout(1500)
    print('dialog:', p.get_by_text(re.compile('Xác nhận địa chỉ email mới|Confirm the new e-mail address')).count())
    shot(p, '720-email-confirm-dialog-vi')
    dlg = p.get_by_role('dialog')
    dlg.locator('input[name=username]').fill('dco.test1'); dlg.locator('input[name=password]').fill('Wrong@123456')
    dlg.get_by_role('button', name=re.compile('^(Xác nhận|Confirm)$')).click(); p.wait_for_timeout(2500)
    print('refusal:', dlg.get_by_role('alert').inner_text() if dlg.get_by_role('alert').count() else None)
    shot(p, '721-email-confirm-refused-vi')
    br.close()
