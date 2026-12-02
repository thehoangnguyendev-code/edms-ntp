"""DEV only (2026-12-02): the Department filter of Document Impact Assessment offers "All departments" only to a person with training.scope.all.
  640/641: dco.test1 (holds the scope, account department "Quality" matches no department): the screen opens on All departments; the filter open.
  642: uat31.head.qc (no scope): the filter open, no "All departments".
One login per person, Vietnamese. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


def page_of(br, user):
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    t = p.get_by_text('Tiếng Việt')
    if t.count(): t.first.click(); p.wait_for_timeout(800)
    p.locator('input[name=username]').fill(user); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/training-management/document-impact-assessment', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    return p


def open_department_filter(p, shown):
    # the filter button shows the department it is on
    p.locator(f'button:has-text("{shown}")').first.click(); p.wait_for_timeout(1200)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = page_of(br, 'dco.test1')
    open_department_filter(p, 'Tất cả bộ phận'); shot(p, '641-impact-dco-filter-has-all-departments')
    print('dco options:', [t.strip() for t in p.locator('[role=option]').all_inner_texts()][:4])
    p.context.close()
    p = page_of(br, 'uat31.head.qc')
    open_department_filter(p, 'Quality Control'); shot(p, '642-impact-head-filter-without-all-departments')
    print('head options:', [t.strip() for t in p.locator('[role=option]').all_inner_texts()][:4])
    br.close()
