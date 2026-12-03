"""DEV only (2026-12-02): screenshots of Personal Information (dco.test1) and of the Data Privacy Notice page. One login (dco.test1), Vietnamese.
Nothing is saved: the password tab is only filled to show the check of the current password (refused on screen, no request is sent).
DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'


def shot(p, name, full=False):
    p.screenshot(path=os.path.join(OUT, name + '.png'), full_page=full); print('shot', name, flush=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
    p = ctx.new_page(); p.set_default_timeout(25000)

    # 1. the sign-in screen: the link to the notice
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3500)
    link = p.get_by_role('link', name=re.compile('Thông báo về Bảo vệ Dữ liệu Cá nhân|Data Privacy Notice'))
    print('sign-in link:', link.count(), link.first.get_attribute('href'), link.first.get_attribute('target'))
    shot(p, '700-login-privacy-link-vi')
    with ctx.expect_page() as newtab:
        link.first.click()
    n = newtab.value; n.wait_for_load_state('domcontentloaded'); n.wait_for_timeout(3000)
    print('new tab:', n.url, '| title:', n.title())
    shot(n, '701-privacy-notice-vi')
    n.locator('aside a[data-toc-id="rights"]').click(); n.wait_for_timeout(1500)
    print('after choosing a section:', n.url, '| rights title top:', round(n.locator('#rights').bounding_box()['y']), '| header visible:', n.locator('header').is_visible())
    shot(n, '702-privacy-notice-section-rights-vi')
    print('icons in section titles:', n.locator('section h2 svg').count(), '| number font:', n.locator('section h2 span').first.evaluate('e=>getComputedStyle(e).fontFamily+" / "+getComputedStyle(e).fontVariantNumeric'))
    n.set_viewport_size({'width': 390, 'height': 844}); n.wait_for_timeout(800)
    n.locator('main button[aria-expanded]').first.click(); n.wait_for_timeout(800)
    shot(n, '703-privacy-notice-mobile-contents-vi')
    n.close()

    # 2. Personal Information as dco.test1
    p.locator('input[name=username]').fill('dco.test1'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/profile', wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    shot(p, '710-profile-account-vi')
    p.get_by_role('tab', name=re.compile('Mật Khẩu|Password')).click(); p.wait_for_timeout(2500)
    print('sidebar search value:', repr(p.locator('input[name="sidebar-menu-filter"]').input_value()))
    print('sessions:', [t.strip() for t in p.locator('text=/Edge|Chrome|Python|Firefox|Safari|Unknown Device/').all_inner_texts()][:4])
    shot(p, '711-profile-password-vi')
    print('current password field:', p.get_by_placeholder(re.compile('Nhập mật khẩu hiện tại|Enter current password')).count())
    br.close()
