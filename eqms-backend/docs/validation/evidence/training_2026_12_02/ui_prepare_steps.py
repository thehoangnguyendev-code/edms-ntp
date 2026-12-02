"""DEV only (2026-12-02): the steps "To prepare this training" of a document training after DEC-TRAINING-2026-12-02-02.
  660 (English): step 2 says to wait for the departments' lists; step 3 (confirm the list) carries the note that a list sent again still updates the participants until Notified.
One login (admin; the account is set to English, so the screens are English; dco.test1 cannot prepare this training), Vietnamese. DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(HERE, 'state.json')))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    t = p.get_by_text('Tiếng Việt')
    if t.count(): t.first.click(); p.wait_for_timeout(800)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(f"{B}/training-management/activities/{S['activityId']}/edit", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    box = p.get_by_text(re.compile(r'Để chuẩn bị|To prepare this training')).first
    box.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    print('wait step:', p.get_by_text('Chờ các bộ phận đánh giá ảnh hưởng').count())
    print('hint:', p.get_by_text('vẫn được cập nhật cho đến khi gửi thông báo').count())
    box.locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]').screenshot(path=os.path.join(OUT, '660-prepare-steps-document-training-en.png'))
    p.screenshot(path=os.path.join(OUT, '661-prepare-steps-page-en.png')); print('shots 660, 661')
    br.close()
