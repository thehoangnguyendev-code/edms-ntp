"""DEV only: replaces the pictures of the 6 sign-in slides (no label baked in any more) and fills label, title and subtitle in English and Vietnamese, then saves.
Transition and panel side are left as they are. One login (admin). DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUTD = os.path.join(HERE, 'out2')
SL = json.load(open(os.path.join(HERE, 'slides2.json'), encoding='utf-8'))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
EN = lambda f: f'[id^="login-slide-{f}-"]:not([id^="login-slide-{f}-vi-"])'
VI = lambda f: f'[id^="login-slide-{f}-vi-"]'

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
    rows = p.locator(EN('title')).count()
    if rows != len(SL) or p.locator(VI('title')).count() != len(SL):
        print('the screen does not show 6 slides with the two languages: stop, nothing changed', rows); br.close(); sys.exit(1)
    for i, s in enumerate(SL):
        with p.expect_file_chooser() as fc:
            p.get_by_role('button', name=re.compile(r'Change picture|Đổi ảnh', re.I)).nth(i).click()
        fc.value.set_files(os.path.join(OUTD, f"slide-{i + 1}-{s['file']}.jpg")); p.wait_for_timeout(1200)
        for sel, val in ((EN('label'), s['label']), (EN('title'), s['titleEn']), (EN('subtitle'), s['subtitleEn']),
                         (VI('label'), s['labelVi']), (VI('title'), s['titleVi']), (VI('subtitle'), s['subtitleVi'])):
            p.locator(sel).nth(i).fill(val)
        print('slide', i + 1, 'done', flush=True)
    p.screenshot(path=os.path.join(HERE, 'config-bilingual.png'), full_page=False)
    p.get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).first.click(); p.wait_for_timeout(1500)
    p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^\s*(Save|Lưu)\s*$', re.I)).last.click(); p.wait_for_timeout(5000)
    print('saved toast:', p.get_by_text(re.compile('Changes saved', re.I)).count())
    br.close()
