"""DEV only (2026-12-02): screenshots after DEC-TRAINING-2026-12-02-02. One login (admin), Vietnamese.
  630: Revision Details > Training Information: dates from the training activity, read-only boxes, Training Period (Days), hints when a date is not filled yet.
  631: Training Activity Details > Participants: the cards of the departments above the one table, the column Source.
DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(HERE, 'state.json')))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'


def shot(p, name, full=False):
    p.screenshot(path=os.path.join(OUT, name + '.png'), full_page=full); print('shot', name, flush=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    t = p.get_by_text('Tiếng Việt')
    if t.count(): t.first.click(); p.wait_for_timeout(800)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)

    p.goto(f"{B}/documents/revisions/{S['revisionId']}", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    tab = p.get_by_role('tab', name=re.compile(r'Thông tin đào tạo|Training Information', re.I))
    (tab.first if tab.count() else p.get_by_text(re.compile(r'Thông tin đào tạo|Training Information', re.I)).first).click()
    p.wait_for_timeout(3000)
    shot(p, '630-revision-training-information-vi')
    print('boxes:', [b.get_attribute('placeholder') or b.input_value() for b in p.locator('input[readonly]').all()][:8])

    p.goto(f"{B}/training-management/activities/{S['activityId']}", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    tab = p.get_by_role('tab', name=re.compile(r'Người tham gia|Participants', re.I))
    (tab.first if tab.count() else p.get_by_text(re.compile(r'Người tham gia|Participants', re.I)).first).click()
    p.wait_for_timeout(4000)
    shot(p, '631-activity-participants-one-table-vi', full=True)
    br.close()
