"""DEV only (2026-12-05): overlays that their screen takes away at once now fade out (ModalExitMarker). The Add Session dialog is closed three ways (Esc, Huỷ, X); each time a
still copy is on the page half way through and gone afterwards, and the dialog can be opened again. One login (admin), nothing saved. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
STATE = "() => ({ ghosts: document.querySelectorAll('[data-modal-leaving]').length, dialogs: document.querySelectorAll('[role=dialog]').length, op: [...document.querySelectorAll('[data-modal-leaving] > *')].map(e => +getComputedStyle(e).opacity) })"
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/training-management/activities/new', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    add = p.get_by_role('button', name=re.compile(r'Thêm buổi|Add session', re.I)).first
    for how, close in [('Esc', lambda: p.keyboard.press('Escape')), ('Huỷ', lambda: p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^(Huỷ|Hủy|Cancel)$')).click()),
                       ('X', lambda: p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^(Đóng|Close)$')).click())]:
        add.click(); p.wait_for_timeout(900)
        close(); p.wait_for_timeout(70); half = p.evaluate(STATE)
        if how == 'Esc': p.screenshot(path=os.path.join(OUT, '800-vi-dialog-closing.png')); print('shot 800')
        p.wait_for_timeout(700); end = p.evaluate(STATE)
        check(f'M1 closing by {how}: a fading copy half way, no dialog left for the person', half['ghosts'] == 1 and half['dialogs'] == 0 and any(0 < o < 1 for o in half['op']), half)
        check(f'M2 closing by {how}: nothing left afterwards', end['ghosts'] == 0 and end['dialogs'] == 0, end)
    check('M3 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
