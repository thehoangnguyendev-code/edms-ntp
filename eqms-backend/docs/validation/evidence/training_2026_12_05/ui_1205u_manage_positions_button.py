"""DEV only (2026-12-05): "Manage Work Positions" sits with the footer / header command buttons of a matrix version, only for training.admin.manage.
admin has it; uat31.head.qa (training.matrix.manage) does not. Nothing is saved. One login per account. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); PW = os.environ['DEVPW']; B = 'http://localhost:3000'
V = 'bb406d2f-d710-4562-a97d-443b5d28feb9'   # Quality Assurance, version 6 (DRAFT)
NAME = re.compile(r'^(Quản lý Vị trí Công việc|Manage Work Positions)$', re.I)
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    for user, allowed, shot in (('admin', True, '835-vi-matrix-manage-positions-admin'), ('uat31.head.qa', False, '836-vi-matrix-manage-positions-head')):
        ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
        errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
        p.locator('input[name=username]').fill(user); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
        p.goto(B + f'/training-management/matrix/{V}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
        vi = p.get_by_text('Tiếng Việt').locator('visible=true')
        if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
        back = p.get_by_role('button', name=re.compile(r'^(Quay lại|Back)$', re.I))
        check(f'{user}: the matrix version is open', back.count() >= 1, p.url)
        buttons = p.get_by_role('button', name=NAME)
        p.screenshot(path=os.path.join(OUT, shot + '.png'))
        if allowed:
            check(f'{user}: shown twice, in the header and in the footer row', buttons.count() == 2, buttons.count())
            tops = [buttons.nth(i).bounding_box()['y'] for i in range(buttons.count())]
            backs = [back.nth(i).bounding_box()['y'] for i in range(back.count())]
            check(f'{user}: each beside a Back button', all(any(abs(t - y) < 60 for y in backs) for t in tops), (tops, backs))
            p.get_by_role('tab', name=re.compile(r'Thông Tin Chung|General Information', re.I)).first.click(); p.wait_for_timeout(1200)
            check(f'{user}: still there on another tab', p.get_by_role('button', name=NAME).count() == 2)
            p.get_by_role('button', name=NAME).first.click(); p.wait_for_timeout(5000)
            check(f'{user}: opens Work Positions', p.get_by_placeholder(re.compile(r'Tìm mã|Search code', re.I)).locator('visible=true').count() >= 1, p.url)
        else:
            check(f'{user}: not shown', buttons.count() == 0, buttons.count())
        check(f'{user}: no page error', not errors, errors[:3])
        ctx.close()
    br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
