"""DEV only (2026-12-02): screenshots of the three Document Control list templates and of the Controlled Copy case (SOP.7219). One login. DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = sys.argv[1]; PW = os.environ['DEVPW']; B = 'http://localhost:3000'
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
T = json.load(open(os.path.join(HERE, '..', 'dc_duties_2026_12_02', 'files_dev', 'templates.json')))


def shot(p, name):
    p.screenshot(path=f'{OUT}/{name}.png'); print('shot', name, flush=True)


def go(p, path, wait=7000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_page(viewport={'width': 1600, 'height': 1000})
    p.goto(B + '/login', wait_until='networkidle'); p.wait_for_timeout(3000)
    p.locator('input').nth(0).press_sequentially('admin', delay=30)
    p.locator('input[type=password]').press_sequentially(PW, delay=20); p.keyboard.press('Enter'); p.wait_for_timeout(9000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    print('url after login', p.url)
    go(p, '/report/template-management')
    p.locator('input[type=text]:visible, input:not([type]):visible').nth(1).fill('EQMS - '); p.wait_for_timeout(3500)
    shot(p, '500-dev-report-templates-the-three-lists')
    go(p, f"/report/template-management/{T['effective']}", 8000)
    shot(p, '501-dev-effective-document-list-template')
    go(p, f"/report/template-management/{T['plan']}", 8000)
    shot(p, '502-dev-document-review-plan-template')
    go(p, f"/report/template-management/{T['copies']}", 8000)
    shot(p, '503-dev-all-controlled-copies-template')
    go(p, '/documents/controlled-copies/all', 8000)
    box = p.locator('input[type=text]:visible, input[type=search]:visible, input:not([type]):visible').first
    box.fill('SOP.7219'); p.wait_for_timeout(4000)
    shot(p, '504-dev-controlled-copies-of-SOP-7219')
    row = p.get_by_text('CC.SOP.7219.005').first
    if row.count():
        row.click(); p.wait_for_timeout(8000); shot(p, '505-dev-copy-005-recalled-detail')
    go(p, '/documents/controlled-copies/all', 6000)
    p.locator('input[type=text]:visible, input[type=search]:visible, input:not([type]):visible').first.fill('CC.SOP.7219.006'); p.wait_for_timeout(4000)
    row = p.get_by_text('CC.SOP.7219.006').first
    if row.count():
        row.click(); p.wait_for_timeout(8000); shot(p, '506-dev-copy-006-lost-detail')
    br.close()
