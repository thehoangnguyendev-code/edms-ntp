"""DEV only: replaces the pictures of the 6 sign-in slides (Change picture on each slide card), keeps their texts, saves. One login (admin).
DEVPW from the environment, never written. The pictures are the published slides in docs/branding/login-slides (build2.py --publish)."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
SLIDES_DIR = os.path.dirname(HERE)
SL = json.load(open(os.path.join(HERE, 'slides2.json'), encoding='utf-8'))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
FILES = [os.path.join(SLIDES_DIR, f"slide-{i + 1}-{s['file']}.jpg") for i, s in enumerate(SL)]
missing = [f for f in FILES if not os.path.exists(f)]
if missing:
    print('pictures missing, nothing changed:', missing); sys.exit(1)

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/settings/configuration/general', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    p.get_by_role('tab', name=re.compile(r'Sign-in Screen|Màn hình đăng nhập', re.I)).first.click(); p.wait_for_timeout(2000)

    # one card per slide: the card is the list item that holds the expand button of the slide
    cards = p.locator('li').filter(has=p.locator('button[aria-controls][aria-expanded]'))
    if cards.count() != len(SL):
        print(f'{cards.count()} slides on DEV, {len(SL)} expected: stop, nothing changed'); br.close(); sys.exit(1)
    for i, s in enumerate(SL):
        card = cards.nth(i)
        toggle = card.locator('button[aria-controls][aria-expanded]').first
        if toggle.get_attribute('aria-expanded') != 'true':
            toggle.click(); p.wait_for_timeout(700)
        # the card shows the texts of one language: the English or the Vietnamese title of this slide must be there
        shown = card.locator('input[id^="login-slide-title-"]').first.input_value()
        if shown not in (s.get('titleEn') or s['title'], s.get('titleVi') or s['title'], s['title']):
            print(f'slide {i + 1} is not the expected one ({shown!r}): stop, nothing changed'); br.close(); sys.exit(1)
        before = card.locator('img[alt^="Slide "]').first.get_attribute('src')
        with p.expect_file_chooser() as fc:
            card.get_by_role('button', name=re.compile(r'Change picture|Đổi ảnh', re.I)).first.click()
        fc.value.set_files(FILES[i]); p.wait_for_timeout(2500)
        after = card.locator('img[alt^="Slide "]').first.get_attribute('src')
        print('replaced', i + 1, 'changed' if after != before else 'NOT CHANGED', flush=True)
    p.get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).first.click(); p.wait_for_timeout(1500)
    p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).last.click(); p.wait_for_timeout(5000)
    p.screenshot(path=os.path.join(os.environ.get('TEMP', HERE), 'eqms-login-slides-after-save.png'))
    print('saved; screenshot of the page after saving in the temporary folder')
    br.close()
