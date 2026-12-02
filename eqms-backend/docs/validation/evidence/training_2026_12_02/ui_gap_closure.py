"""DEV only (2026-12-02): screenshots of the points closed on 2026-12-02 (needs state.json of e2e_gap_closure.py). One login for each of three people. DEVPW from the environment, never written.
  dco.test1 (Vietnamese, wide and narrow touch screen): the days of the training on the Distribution List and its dialog;
  uat31.head.qc (English): the line of the Document Impact Assessment, its Audit Trail tab opened on the department, and the list of people;
  admin (English): the training activity with the departments that need training and its people."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(HERE, 'state.json')))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


def login(br, user, vietnamese=False, viewport=None, touch=False):
    ctx = br.new_context(viewport=viewport or {'width': 1600, 'height': 1000}, has_touch=touch, is_mobile=touch)
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    if vietnamese:
        t = p.get_by_text('Tiếng Việt')
        if t.count(): t.first.click(); p.wait_for_timeout(800)
    p.locator('input[name=username]').fill(user); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    return p


def open_tab(p, pattern):
    p.get_by_role('tab', name=re.compile(pattern, re.I)).first.click() if p.get_by_role('tab', name=re.compile(pattern, re.I)).count() else p.get_by_text(re.compile(pattern, re.I)).first.click()
    p.wait_for_timeout(2500)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)

    # ---- Document Control, Vietnamese
    p = login(br, 'dco.test1')
    print('dco url', p.url)
    p.get_by_text('Tiếng Việt').first.click(); p.wait_for_timeout(2000)
    p.goto(f"{B}/documents/revisions/training/{S['revisionId']}", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    open_tab(p, r'Danh sách phân phối|Distribution List')
    shot(p, '600-dco-vi-distribution-list-training-days')
    change = p.get_by_role('button', name=re.compile(r'Thay đổi|Change'))
    if change.count():
        change.first.click(); p.wait_for_timeout(1500); shot(p, '601-dco-vi-training-days-dialog')
        p.keyboard.press('Escape'); p.wait_for_timeout(500)
    else:
        print('no Change button', [t.strip() for t in p.locator('button').all_inner_texts() if t.strip()][:20])
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(1500)
    shot(p, '602-dco-vi-narrow-distribution-list')
    if change.count():
        change.first.tap() if False else change.first.click(); p.wait_for_timeout(1500); shot(p, '603-dco-vi-narrow-training-days-dialog')
    p.context.close()

    # ---- head of Quality Control, English: the line
    p = login(br, 'uat31.head.qc')
    p.goto(f"{B}/training-management/document-impact-assessment/{S['qcLine']}", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    shot(p, '610-qc-line-detail')
    p.context.close()

    # ---- admin, English: the activity
    p = login(br, 'admin')
    p.goto(f"{B}/training-management/document-impact-assessment/{S['qcLine']}", wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    open_tab(p, r'^(Audit Trail|Nhật ký.*)$'); p.wait_for_timeout(3000)
    shot(p, '611-admin-line-audit-trail-opened-on-the-department')
    print('search box value:', p.get_by_role('textbox').first.input_value())
    p.goto(f"{B}/training-management/activities/{S['activityId']}", wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    shot(p, '620-activity-departments-and-people')
    br.close()
