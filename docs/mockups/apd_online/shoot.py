import os
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='msedge', headless=True); p = b.new_page(viewport={'width': 1140, 'height': 640})
    p.goto('file:///' + os.path.join(here, 'ban_mau_cap_nhat_apd.html').replace(os.sep, '/'))
    for i in range(5):
        p.evaluate(f'show({i})'); p.screenshot(path=os.path.join(here, f'buoc-{i+1}.png'), full_page=True)
    b.close()
