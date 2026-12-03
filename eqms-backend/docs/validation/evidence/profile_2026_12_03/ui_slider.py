"""DEV only (2026-12-03): the animated slider (Animate UI) of Time per slide, Vietnamese. One admin login; nothing is saved."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['DEVPW']; B = 'http://localhost:3000'; PATH = os.environ['CFG']
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    print('after login:', p.url)
    p.goto(B + PATH, wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    p.get_by_role('tab', name=re.compile('Màn Hình Đăng Nhập|Sign-in Screen|Login Screen', re.I)).first.click(); p.wait_for_timeout(2500)
    s = p.get_by_role('slider', name=re.compile('Thời gian mỗi slide|Time per slide'))
    print('slider:', s.count(), s.first.input_value() if s.count() else None)
    s.first.locator('xpath=ancestor::div[contains(@class,"grid")][1]').scroll_into_view_if_needed(); p.wait_for_timeout(800)
    box = s.first.locator('xpath=ancestor::div[contains(@class,"grid")][1]').bounding_box()
    p.screenshot(path=os.path.join(OUT, '750-slide-time-slider-vi.png'), clip={'x': box['x'] - 20, 'y': box['y'] - 20, 'width': box['width'] + 40, 'height': box['height'] + 40})
    print('note:', p.get_by_text(re.compile('Mỗi slide hiển thị|Each slide stays')).all_inner_texts())
    br.close()
