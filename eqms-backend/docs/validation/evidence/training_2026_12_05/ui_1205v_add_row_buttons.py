"""DEV only (2026-12-05): "Add Training Topic" and "Add SOP" sit on the line right above the matrix table; each still opens its dialog, which is closed without saving.
One login (admin). DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); PW = os.environ['DEVPW']; B = 'http://localhost:3000'
V = 'bb406d2f-d710-4562-a97d-443b5d28feb9'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    topic = p.get_by_role('button', name=re.compile(r'^Thêm chủ đề đào tạo$', re.I)); sop = p.get_by_role('button', name=re.compile(r'^Thêm SOP$', re.I))
    table = p.locator('table').first.bounding_box(); search = p.get_by_placeholder(re.compile(r'chủ đề', re.I)).locator('visible=true').first.bounding_box(); a = topic.bounding_box()
    check('A1 one of each button', topic.count() == 1 and sop.count() == 1, (topic.count(), sop.count()))
    check('A2 below the filters and right above the table', a['y'] > search['y'] + search['height'] and 0 <= table['y'] - (a['y'] + a['height']) <= 30, (search, a, table))
    p.screenshot(path=os.path.join(OUT, '837-vi-matrix-add-buttons-above-table.png'))
    for i, (name, b) in enumerate((('topic', topic), ('SOP', sop))):
        b.click(); p.wait_for_timeout(1500)
        check(f'A{3+i} Add {name} opens its dialog', p.get_by_role('dialog').locator('visible=true').count() >= 1)
        p.get_by_role('dialog').locator('visible=true').last.get_by_role('button', name=re.compile(r'^(Huỷ|Hủy|Đóng|Cancel|Close)$', re.I)).first.click(); p.wait_for_timeout(1500)
    p.set_viewport_size({'width': 420, 'height': 900}); p.wait_for_timeout(2000)
    topic.scroll_into_view_if_needed(); x, y = topic.bounding_box(), sop.bounding_box()
    check('A5 on a phone width both stay inside the screen', all(r['x'] >= 0 and r['x'] + r['width'] <= 421 for r in (x, y)), (x, y))
    p.screenshot(path=os.path.join(OUT, '838-vi-matrix-add-buttons-narrow.png'))
    check('A6 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
