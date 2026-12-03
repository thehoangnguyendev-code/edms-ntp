"""DEV only (2026-12-03): on the multi-factor setup screen a wrong code says why and keeps the person signed in (it used to sign them out).
dco.test1, one login. The setup leaves a switched-off app factor, which is removed at the end. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import sqlx   # noqa: E402
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
# the setup screen is shown only when MFA is required: required by the administrator for the run, put back at the end
sqlx("update app_users set mfa_required_by_admin = true where username='dco.test1'")
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='msedge', headless=True)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900})
        ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
        p = ctx.new_page(); p.set_default_timeout(25000)
        p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
        p.locator('input[name=username]').fill('dco.test1'); p.locator('input[name=password]').fill(PW)
        p.keyboard.press('Enter'); p.wait_for_timeout(8000)
        btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
        if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
        if 'mfa-setup' not in p.url: p.goto(B + os.environ['MFA_PATH'], wait_until='domcontentloaded'); p.wait_for_timeout(4000)
        print('setup screen url:', p.url, '| headings:', p.locator('h1').all_inner_texts()); p.screenshot(path=os.path.join(OUT, '759-mfa-setup-start.png'))
        p.get_by_text(re.compile('Authenticator App|Ứng dụng xác thực')).first.click(); p.wait_for_timeout(3000)
        for i in range(6):
            p.locator('input.otp-input').nth(i).fill('0')
        p.get_by_role('button', name=re.compile('Verify & Finalize|Xác minh')).click(); p.wait_for_timeout(5000)
        alert = p.get_by_role('alert')
        print('message:', alert.inner_text() if alert.count() else None)
        print('still on the setup screen:', p.url)
        p.screenshot(path=os.path.join(OUT, '760-mfa-setup-wrong-code-vi.png'))
        br.close()
finally:
    sqlx("delete from mfa_factors where user_id=(select id from app_users where username='dco.test1') and enabled = false")
    sqlx("update app_users set mfa_enabled=false, mfa_email_fallback_enabled=false, mfa_required_by_admin=false where username='dco.test1'")
