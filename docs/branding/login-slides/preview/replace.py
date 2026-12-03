"""DEV only: replaces the pictures of the 6 sign-in slides (Change picture on each row), keeps titles and subtitles, saves. One login (admin).
DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUTD = os.path.join(HERE, 'out2')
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
    titles = [t.input_value() for t in p.locator('input[id^=login-slide-title-]').all()]
    if titles != [s['title'] for s in SL]:
        print('the slides on DEV are not the six expected: stop, nothing changed', titles); br.close(); sys.exit(1)
    before = [i.get_attribute('src')[:80] for i in p.locator('img[alt^="Slide "]').all()]
    for i, s in enumerate(SL):
        with p.expect_file_chooser() as fc:
            p.get_by_role('button', name=re.compile(r'Change picture|Đổi ảnh', re.I)).nth(i).click()
        fc.value.set_files(os.path.join(OUTD, f"slide-{i + 1}-{s['file']}.jpg")); p.wait_for_timeout(1200)
        print('replaced', i + 1, flush=True)
    after = [i.get_attribute('src')[:80] for i in p.locator('img[alt^="Slide "]').all()]
    print('pictures changed:', sum(a != b for a, b in zip(before, after)), 'of', len(after))
    p.get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).first.click(); p.wait_for_timeout(1500)
    p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).last.click(); p.wait_for_timeout(5000)
    print('toast:', p.get_by_text(re.compile('Changes saved', re.I)).count())
    br.close()
