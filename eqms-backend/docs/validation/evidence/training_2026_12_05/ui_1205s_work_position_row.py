"""DEV only (2026-12-05): from the list, the row menu of the TEST Work Position (and of no other row: the row is found by its code) opens its edit page; then it is
deactivated. argv[1]: the code of the test position. One login (admin). DEVPW from the environment."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; CODE = sys.argv[1]
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + '/settings/administration/training/job-roles', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    search = p.get_by_placeholder(re.compile(r'Tìm mã|Search code', re.I)).locator('visible=true').first
    def row():
        search.fill(''); search.fill(CODE)
        r = p.locator('table tbody tr').filter(has_text=CODE); r.first.wait_for(); p.wait_for_function('c => document.querySelectorAll("table tbody tr").length === 1', arg=CODE, timeout=15000)
        return r.first
    row().locator('button').last.click(); p.wait_for_timeout(800)
    p.get_by_text(re.compile(r'^(Chỉnh sửa Vị trí Công việc|Edit Work Position)$')).last.click(); p.wait_for_timeout(3500)
    check('P12 the row menu opens the edit page of that Work Position', p.url.endswith('/edit') and p.locator('input[maxlength="40"]').input_value() == CODE, p.url)
    p.get_by_role('button', name=re.compile(r'^(Quay lại|Back)$')).first.click(); p.wait_for_timeout(3000)
    r = row(); r.locator('button').last.click(); p.wait_for_timeout(800)
    p.get_by_text(re.compile(r'(Ngừng hoạt động|Vô hiệu hoá|Vô hiệu hóa|Deactivate)')).last.click(); p.wait_for_timeout(3500)
    text = row().inner_text()
    check('P13 the test position is shown inactive', re.search(r'Không hoạt động|Ngừng|Inactive', text) is not None, text)
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
