"""DEV only (2026-12-05): the Add Session dialog is wider and says "Hình thức đào tạo", "Đánh giá đào tạo", "Địa điểm đào tạo". One login (admin); nothing is saved:
the dialog is closed with Escape. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/training-management/activities/new', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    add = p.get_by_role('button', name=re.compile(r'Thêm buổi|Add session', re.I))
    print('url', p.url, 'add buttons', add.count())
    add.first.click(); p.wait_for_timeout(2000)
    d = p.get_by_role('dialog').last
    for label in ['Hình thức đào tạo', 'Đánh giá đào tạo', 'Địa điểm đào tạo']:
        check(f'S1 the dialog has the label "{label}"', d.get_by_text(re.compile(label)).count() > 0)
    check('S2 the old wording is gone', d.get_by_text(re.compile(r'Địa điểm vật lý|^Chế độ$')).count() == 0)
    check('S2b the assessment choice says "(mặc định SOP)", no English suffix', d.get_by_text(re.compile(r'mặc định SOP')).count() > 0 and d.get_by_text(re.compile(r'SOP default')).count() == 0)
    width = d.evaluate("e => { const c = [...e.querySelectorAll('div')].find(x => /max-w-5xl/.test(x.className)); return (c || e).getBoundingClientRect().width; }")
    check('S3 the dialog is wide (about 1024px)', 900 <= width <= 1030, width)
    p.screenshot(path=os.path.join(OUT, '795-vi-add-session-dialog-wide.png')); print('shot 795')
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(1000)
    p.screenshot(path=os.path.join(OUT, '796-vi-add-session-dialog-phone.png')); print('shot 796')
    p.keyboard.press('Escape'); ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
