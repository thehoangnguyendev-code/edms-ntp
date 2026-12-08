import os
from playwright.sync_api import sync_playwright
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge', headless=True)
    for v in 'abcde':
        for kho, w in (('desktop', 1000), ('mobile', 390)):
            p = b.new_page(viewport={'width': w, 'height': 800}); p.goto('file:///' + os.path.join(here, v + '.html').replace(os.sep, '/')); p.wait_for_timeout(300)
            over = p.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            print(v, kho, 'cuộn ngang', over)
            p.screenshot(path=os.path.join(here, f'{v}-{kho}.png'), full_page=True); p.close()
        d, m = Image.open(os.path.join(here, f'{v}-desktop.png')), Image.open(os.path.join(here, f'{v}-mobile.png'))
        h = max(d.height, m.height); sheet = Image.new('RGB', (d.width + m.width + 40, h), '#e2e8f0'); sheet.paste(d, (0, 0)); sheet.paste(m, (d.width + 40, 0)); sheet.save(os.path.join(here, f'phuong-an-{v}.png'))
    b.close()
