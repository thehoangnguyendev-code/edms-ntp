"""DEV only (2026-12-04): the avatar and name of the participant list centred; a department name in the people dialog shown as stored. One login (admin), nothing saved.
DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
ACT = '52037b57-179f-49eb-aa2a-acfb65da407e'   # TRN/QC/26-172


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)

    p.goto(B + f'/training-management/activities/{ACT}?tab=participants', wait_until='domcontentloaded'); p.wait_for_timeout(7000)
    tab = p.get_by_role('tab', name=re.compile(r'Người Tham Gia|Participants', re.I))
    if tab.count(): tab.first.click(); p.wait_for_timeout(3000)
    row = p.get_by_text('Trần Thị Bình (UAT)')
    if row.count(): row.first.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    shot(p, '750-vi-participant-name-centred')

    p.goto(B + '/training-management/document-impact-assessment', wait_until='domcontentloaded'); p.wait_for_timeout(6000)
    p.get_by_placeholder(re.compile(r'Tìm số tài liệu|Search document number', re.I)).locator('visible=true').first.fill('SOP.10602'); p.wait_for_timeout(4000)
    menu = p.locator('table button[aria-haspopup], table button[aria-label]').last
    if menu.count():
        menu.click(); p.wait_for_timeout(1500)
        item = p.get_by_text(re.compile(r'Gửi danh sách cho DCO'))
        if item.count():
            item.first.click(); p.wait_for_timeout(4000); shot(p, '751-vi-people-dialog-department-as-stored')
        else:
            print('menu item not found'); shot(p, '751-menu-missing')
    else:
        print('row menu not found'); shot(p, '751-row-missing')
    ctx.close(); br.close()
