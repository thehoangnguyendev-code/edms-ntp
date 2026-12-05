"""DEV only (2026-12-05): a deleted row parts to the two sides and the rows below close up (lib/rowRemoval). No data is deleted: the browser answers the DELETE itself
(page.route), once with success and once with a failure; the matrix draft line is removed on screen only and never saved. One login (admin). DEVPW from the environment."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; DRAFT = 'bb406d2f-d710-4562-a97d-443b5d28feb9'
results = []; calls = []; mode = {'ok': True}
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
STATE = """(key) => { const row = [...document.querySelectorAll('[data-table-row]')].find(r => r.getAttribute('data-table-row') === key); if (!row) return null;
  const c = [...row.children]; const t = e => new DOMMatrix(getComputedStyle(e).transform === 'none' ? undefined : getComputedStyle(e).transform).m41;
  const next = row.nextElementSibling; return { first: t(c[0]), last: t(c[c.length - 1]), opacity: +getComputedStyle(c[0]).opacity, nextY: next ? new DOMMatrix(getComputedStyle(next).transform === 'none' ? undefined : getComputedStyle(next).transform).m42 : 0 }; }"""
GHOST = """() => { const h = document.querySelector('[data-row-leaving]'); if (!h) return null; const c = [...h.querySelector('tr').children];
  const x = e => new DOMMatrix(getComputedStyle(e).transform === 'none' ? undefined : getComputedStyle(e).transform).m41;
  return { first: x(c[0]), last: x(c[c.length - 1]), opacity: +getComputedStyle(c[0]).opacity, dialogs: document.querySelectorAll('[role=dialog]').length }; }"""
deleted = []
def answer(route):
    if route.request.method == 'GET' and deleted:
        # after the pretended delete the list comes back without that record, as the real server would answer
        response = route.fetch(); data = response.json()
        strip = lambda items: [i for i in items if i.get('id') not in deleted]
        if isinstance(data, list): data = strip(data)
        elif isinstance(data, dict):
            for key in ('data', 'items', 'content'):
                if isinstance(data.get(key), list): data[key] = strip(data[key])
        return route.fulfill(response=response, json=data)
    if route.request.method != 'DELETE': return route.continue_()
    calls.append(route.request.url)
    if mode['ok']: route.fulfill(status=200, content_type='application/json', body='{}')
    else: route.fulfill(status=409, content_type='application/json', body=json.dumps({'error': {'code': 'CONFLICT', 'message': 'In use (test)', 'details': []}}))
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    errors = []; p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('**/api/settings/dictionaries/positions**', answer)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/settings/dictionaries/positions', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    vi = p.get_by_text('Tiếng Việt').locator('visible=true')
    if vi.count(): vi.last.click(); p.wait_for_timeout(3000)
    rows = p.locator('tr[data-table-row]'); key = rows.nth(1).get_attribute('data-table-row'); pretended = key
    def delete_second():
        rows.nth(1).locator('button').last.click(); p.wait_for_timeout(700)
        p.get_by_role('button', name=re.compile(r'^(Xoá|Xóa|Delete)$')).last.click(); p.wait_for_timeout(900)
        confirm = p.get_by_role('dialog').get_by_role('button', name=re.compile(r'Xoá|Xóa|Delete|Xác nhận|Confirm'))
        confirm.last.click()
    count = rows.count()
    deleted.append(key)
    delete_second()
    p.wait_for_timeout(100)
    half = None
    for _ in range(60):
        half = p.evaluate(GHOST)
        if half and half['first'] < -14: break
        p.wait_for_timeout(25)
    p.screenshot(path=os.path.join(OUT, '801-vi-row-leaving-after-delete.png')); print('shot 801')
    p.wait_for_timeout(1500)
    check('R1 after a successful delete the row parts (left and right, fading)', bool(calls) and half and half['first'] < 0 and half['last'] > 0 and half['opacity'] < 1, (len(calls), half))
    check('R2 it is seen after the confirmation dialog has closed', half and half['dialogs'] == 0, half)
    check('R3 nothing is left behind', p.evaluate(GHOST) is None)
    mode['ok'] = False; n = len(calls)
    delete_second(); p.wait_for_timeout(150); failed = p.evaluate(STATE, key)
    check('R4 a refused delete moves nothing', len(calls) == n + 1 and p.evaluate(GHOST) is None, (len(calls) - n, p.evaluate(GHOST)))
    p.keyboard.press('Escape'); p.wait_for_timeout(800)
    # a line that is only on screen (not saved): the matrix draft
    p.goto(B + f'/training-management/matrix/{DRAFT}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    table = p.locator('table').first; table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    row = table.locator('tr[data-table-row]').first; mkey = row.get_attribute('data-table-row')
    row.get_by_role('button', name=re.compile(r'Thao tác khác|More actions')).click(); p.wait_for_timeout(700)
    p.get_by_role('button', name=re.compile(r'Xoá dòng|Remove row')).click(); p.wait_for_timeout(300); half = p.evaluate(GHOST)
    p.wait_for_timeout(2000); gone = p.evaluate(STATE, mkey)
    check('R5 matrix draft: the removed line parts to the two sides', half and half['first'] < 0 and half['last'] > 0, half)
    check('R6 and is then gone (not saved), nothing left behind', gone is None and p.evaluate(GHOST) is None, gone)
    check('R7 no page error', not errors, errors[:3])
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
