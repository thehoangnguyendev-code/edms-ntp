"""DEV only (2026-12-04): screenshots of the window Select Approver of a Planned training activity (owner asked to see it). One login of the organizer uat31.head.qc.
Nothing is saved: two people are ticked, the order is swapped, and the window is closed with Escape. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if 'no-button' in f: os.remove(os.path.join(OUT, f))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
ACTIVITY = sys.argv[1]


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('uat31.head.qc'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    print('after login', p.url)

    for lang, prefix in (('en', '700'), ('vi', '710')):
        if lang == 'vi':
            vi = p.get_by_text('Tiếng Việt')
            if vi.count(): vi.first.click(); p.wait_for_timeout(1500)
        p.goto(f"{B}/training-management/activities/{ACTIVITY}/edit", wait_until='domcontentloaded'); p.wait_for_timeout(8000)
        select = p.get_by_role('button', name=re.compile(r'^(Select Approver|Chọn người phê duyệt)$', re.I))
        if not select.count():
            print('no Select Approver button', [t.strip() for t in p.locator('button').all_inner_texts() if t.strip()][:30]); shot(p, prefix + '-no-button'); continue
        select.first.click(); p.wait_for_timeout(3000)
        shot(p, prefix + f'-{lang}-select-approver-open')
        dialog = p.get_by_role('dialog')
        people = dialog.locator('button[aria-pressed]')
        print(lang, 'people offered', people.count())
        for i in range(min(2, people.count())):
            people.nth(i).click(); p.wait_for_timeout(500)
        shot(p, prefix + f'-{lang}-two-ticked')
        swap = dialog.get_by_role('button', name=re.compile(r'Swap order|Đổi thứ tự|Đảo thứ tự', re.I))
        if swap.count():
            swap.first.click(); p.wait_for_timeout(700); shot(p, prefix + f'-{lang}-order-swapped')
        p.keyboard.press('Escape'); p.wait_for_timeout(800)
    ctx.close(); br.close()
