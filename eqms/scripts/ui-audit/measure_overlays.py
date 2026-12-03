"""Second pass of the nested radius audit: the layers that open over a page (notification bell, global search, row action menu, a dialog, the user menu).
Each is opened, measured and closed with Escape; nothing is chosen or saved. One login (admin). DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'measure_radius.py'), encoding='utf-8').read()
MEASURE = src[src.index('MEASURE = r"""') + len('MEASURE = r"""'):src.index('"""', src.index('MEASURE = r"""') + 15)]
PW = os.environ['DEVPW']; B = 'http://localhost:3000'

def try_open(p, name, opener, found):
    try:
        loc = opener(p)
        if not loc.count(): print('no opener', name); return
        loc.first.click(); p.wait_for_timeout(1200)
        found += p.evaluate(MEASURE, name); print('measured', name, flush=True)
    except Exception as ex:
        print('skipped', name, str(ex)[:100])
    finally:
        p.keyboard.press('Escape'); p.wait_for_timeout(500); p.keyboard.press('Escape'); p.wait_for_timeout(400)

found = []
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(15000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/documents/all', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    try_open(p, 'bell', lambda p: p.locator('header button[aria-label*="otif" i], button[aria-label*="Thông báo"]'), found)
    try_open(p, 'search', lambda p: p.locator('header button[aria-label*="earch" i], button[aria-label*="Tìm"]'), found)
    try_open(p, 'row menu', lambda p: p.locator('table tbody tr button[aria-haspopup], table tbody tr td:last-child button'), found)
    try_open(p, 'user menu', lambda p: p.get_by_text('Nguyen The Hoang'), found)
    try_open(p, 'select open', lambda p: p.locator('button:has-text("All")').nth(1), found)
    p.goto(B + '/report/templates', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    try_open(p, 'report row menu', lambda p: p.locator('table tbody tr td:last-child button'), found)
    p.goto(B + '/training-management/matrix', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    try_open(p, 'dialog (new matrix)', lambda p: p.get_by_role('button', name=re.compile(r'New Matrix|Ma trận mới', re.I)), found)
    br.close()

json.dump(found, open(os.path.join(HERE, 'radius_overlays.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
seen = {}
for f in found:
    k = (f['parent']['cls'], f['child']['cls'], f['outer'], f['gap'], f['inner'])
    seen.setdefault(k, f)
for f in seen.values():
    print(f"{f['page']}: outer {f['outer']} gap {f['gap']} inner {f['inner']} -> {f['expected']} | {f['parent']['tag']} {f['parent']['cls']} | {f['child']['tag']} {f['child']['cls']} {f['child']['text'][:25]}")
print('total', len(found), 'distinct', len(seen))
