"""DEV only (2026-12-03): screenshots of the redesigned /verify-email page. dco.test1 asks for a verification e-mail (one API login), the link is read
from Mailhog and opened in the browser (no sign-in): verified, then the same link again (unavailable), on a computer and on a phone, Vietnamese and English.
dco.test1 had no verified address before; that is put back at the end. DEVPW from the environment, never written."""
import json, os, quopri, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31')); sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
from lib31 import sql, sqlx   # noqa: E402
from api import Client        # noqa: E402
OUT = os.path.join(HERE, 'screens'); B = 'http://localhost:3000'
before = sql("select coalesce(email_verified_at::text,'none') from app_users where username='dco.test1'")[0][0]
since = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time() - 5))
Client('dco.test1').call('POST', '/auth/me/email-verification')
token = None
for _ in range(20):
    items = json.load(urllib.request.urlopen('http://localhost:8025/api/v2/search?kind=to&query=dco.test1@example.local&limit=5'))['items']
    for m in items:
        if m.get('Created', '') < since: continue
        body = quopri.decodestring(m['Content']['Body'].encode()).decode('utf-8', 'replace')
        found = re.search(r'verify-email\?token=([0-9a-f]{64})', body)
        if found: token = found.group(1); break
    if token: break
    time.sleep(2)
print('token found:', bool(token))
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='msedge', headless=True)
        def page(lang, w, h):
            ctx = br.new_context(viewport={'width': w, 'height': h})
            ctx.add_init_script(f"try{{localStorage.setItem('eqms.ui.language.last','{lang}')}}catch(e){{}}")
            return ctx.new_page()
        p = page('vi', 1440, 900)
        p.goto(f'{B}/verify-email?token={token}', wait_until='domcontentloaded'); p.wait_for_timeout(3500)
        print('verified page:', p.locator('h1').inner_text())
        p.screenshot(path=os.path.join(OUT, '740-verify-email-verified-vi.png'))
        p.goto(f'{B}/verify-email?token={token}', wait_until='domcontentloaded'); p.wait_for_timeout(3500)
        print('second time:', p.locator('h1').inner_text())
        p.screenshot(path=os.path.join(OUT, '741-verify-email-unavailable-vi.png'))
        e = page('en', 1440, 900); e.goto(f'{B}/verify-email?token={token}', wait_until='domcontentloaded'); e.wait_for_timeout(3500)
        e.screenshot(path=os.path.join(OUT, '742-verify-email-unavailable-en.png'))
        m = page('vi', 390, 844); m.goto(f'{B}/verify-email?token={token}', wait_until='domcontentloaded'); m.wait_for_timeout(3500)
        m.screenshot(path=os.path.join(OUT, '743-verify-email-unavailable-mobile-vi.png'), full_page=True)
        print('page scrolls on a phone:', m.evaluate("() => { const b=[...document.querySelectorAll('div')].find(d=>getComputedStyle(d).overflowY==='auto'); return b ? b.scrollHeight > b.clientHeight : null }"))
        br.close()
finally:
    sqlx(f"update app_users set email_verified_at = {('null' if before == 'none' else repr(before))} where username='dco.test1'")
    print('put back:', sql("select coalesce(email_verified_at::text,'none') from app_users where username='dco.test1'")[0][0] == before)
