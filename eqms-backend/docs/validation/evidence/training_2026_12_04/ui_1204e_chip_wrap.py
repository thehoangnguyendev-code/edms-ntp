"""DEV only (2026-12-04): a long training-unit chip in the title cell wraps with its text left-aligned (narrow screen, title cell 144px).
One login (uat31.head.qa); the unit is chosen on screen only, nothing saved. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; DRAFT = 'bb406d2f-d710-4562-a97d-443b5d28feb9'
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('uat31.head.qa'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{DRAFT}', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    table = p.locator('table').first; table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    table.get_by_role('button', name=re.compile(r'Thao tác khác|More actions')).nth(1).click(); p.wait_for_timeout(1000)
    p.get_by_text(re.compile(r'Đơn vị đào tạo: Bộ phận liên quan')).first.click(); p.wait_for_timeout(1200)
    chip = table.get_by_text(re.compile(r'^Bộ phận liên quan')).first
    info = chip.evaluate("e => ({align: getComputedStyle(e).textAlign, display: getComputedStyle(e).display, lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))})")
    ok = info['align'] in ('left', 'start') and info['display'] == 'inline-block' and info['lines'] >= 2
    print(('PASS ' if ok else 'FAIL ') + 'C1 the long chip wraps as one block with its text left-aligned', info)
    chip.scroll_into_view_if_needed(); p.wait_for_timeout(500)
    chip.locator('xpath=ancestor::tr').screenshot(path=os.path.join(OUT, '774-vi-narrow-unit-chip-wraps-left.png')); print('shot 774')
    ctx.close(); br.close()
