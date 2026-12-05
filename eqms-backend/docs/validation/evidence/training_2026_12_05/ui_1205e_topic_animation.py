"""DEV only (2026-12-05): "Thêm chủ đề khác" slides the new input down; removing a row parts it to the two sides and closes up. Measured half way and at the end.
One login (admin); nothing is saved, the dialog is closed with Escape. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
JS = """() => [...document.querySelectorAll('[role=dialog] input')].filter(i => /Chủ đề khác|Another topic/i.test(i.placeholder)).map(i => {
  const row = i.closest('.overflow-hidden'); const btn = row.querySelector('button'); return { v: i.value, h: Math.round(row.getBoundingClientRect().height), x: Math.round(i.getBoundingClientRect().x), bx: Math.round(btn.getBoundingClientRect().x) }; })"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/training-management/activities/new', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    if not p.get_by_role('button', name=re.compile(r'Thêm buổi|Add session', re.I)).count():
        print('url', p.url); p.screenshot(path=os.path.join(OUT, '799-debug.png'))
    p.get_by_role('button', name=re.compile(r'Thêm buổi|Add session', re.I)).first.click(); p.wait_for_timeout(1500)
    d = p.get_by_role('dialog').last
    add = d.get_by_role('button', name=re.compile(r'Thêm chủ đề khác'))
    add.click(); p.wait_for_timeout(90); half = p.evaluate(JS); p.wait_for_timeout(600); full = p.evaluate(JS)
    check('N1 the new input grows into place (lower half way than at the end)', len(half) == 1 and len(full) == 1 and half[0]['h'] < full[0]['h'], (half, full))
    add.click(); add.click(); p.wait_for_timeout(600)
    inputs = d.get_by_placeholder(re.compile(r'Chủ đề khác'))
    for i, t in enumerate(['Chủ đề A', 'Chủ đề B', 'Chủ đề C']): inputs.nth(i).fill(t)
    p.screenshot(path=os.path.join(OUT, '797-vi-session-three-further-topics.png')); print('shot 797')
    before = p.evaluate(JS)
    d.get_by_role('button', name=re.compile(r'Xóa chủ đề|Xoá chủ đề|Remove topic', re.I)).nth(1).click(); p.wait_for_timeout(110); mid = p.evaluate(JS)
    p.screenshot(path=os.path.join(OUT, '798-vi-session-topic-leaving.png')); print('shot 798')
    p.wait_for_timeout(900); after = p.evaluate(JS)
    b = next(r for r in before if r['v'] == 'Chủ đề B'); m = next((r for r in mid if r['v'] == 'Chủ đề B'), None)
    check('N2 the removed row parts to the two sides: input to the left, button to the right', m is not None and m['x'] < b['x'] and m['bx'] > b['bx'], (b, m))
    check('N3 then it is gone and the other two stay, in order', [r['v'] for r in after] == ['Chủ đề A', 'Chủ đề C'], after)
    p.keyboard.press('Escape'); ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
