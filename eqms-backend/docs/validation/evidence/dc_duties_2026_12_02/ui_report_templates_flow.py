"""Isolated clone only: screenshots of the three SOP.0001 list templates in the Report Template screens and of the Vietnamese notice of a Vietnamese-language user. DEVPW is the throwaway password of the clone."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = sys.argv[1]; PW = os.environ['DEVPW']; B = 'http://localhost:3112'
os.makedirs(OUT, exist_ok=True)
T = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'files_clone', 'templates.json')))
results = []
def check(label, ok): print(('PASS ' if ok else 'FAIL ') + label); results.append(ok)
def shot(p, name): p.screenshot(path=f'{OUT}/{name}.png'); print('shot', name)
def go(p, path, wait=7000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait)
def login(p, user):
    p.goto(B + '/login', wait_until='networkidle'); p.wait_for_timeout(3000)
    p.locator('input').nth(0).press_sequentially(user, delay=30)
    p.locator('input[type=password]').press_sequentially(PW, delay=20); p.keyboard.press('Enter'); p.wait_for_timeout(9000)
    if p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I)).count(): p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I)).first.click(); p.wait_for_timeout(1500)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_page(viewport={'width': 1600, 'height': 1000}); login(p, 'admin')
    go(p, '/report/template-management')
    p.locator('input[type=text]:visible, input:not([type]):visible').nth(1).fill('EQMS - '); p.wait_for_timeout(3500)
    shot(p, '420-report-templates-management-the-three-lists')
    check('the three lists are in Report Template Management', all(p.get_by_text(n).count() > 0 for n in ('Effective Document List', 'Document Review Plan', 'All Controlled Copies')))
    go(p, f"/report/template-management/{T['effective']}", 8000)
    shot(p, '421-effective-document-list-template-detail')
    p.get_by_role('tab', name=re.compile(r'Fields|Trường|Field', re.I)).first.click(); p.wait_for_timeout(2500)
    shot(p, '422-effective-document-list-template-fields')
    check('the Co-Authors field is on the template', p.get_by_text(re.compile(r'Co-Authors|Đồng tác giả')).count() > 0)
    go(p, '/report/templates')
    shot(p, '423-report-library-the-lists-for-a-user')
    p.context.close()
    p = br.new_page(viewport={'width': 1600, 'height': 1000}); login(p, 'dco.test1')
    go(p, '/notifications', 8000)
    shot(p, '424-vietnamese-notices-of-a-vietnamese-user')
    check('the Vietnamese user reads the notices in Vietnamese', p.get_by_text(re.compile(r'Kế hoạch rà soát tài liệu')).count() > 0)
    br.close()
print('\nALL PASS' if all(results) else '\nSOME FAILED')
