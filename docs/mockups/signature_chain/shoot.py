import os
from playwright.sync_api import sync_playwright
here=os.path.dirname(os.path.abspath(__file__))
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',headless=True)
    for n,name in enumerate(['thao-tac','thiet-lap','gui','chu-ky','ky','in-pdf','3-4-5-o']):
        for kho,w in (('desktop',1060),('mobile',390)):
            if kho=='mobile' and n not in (1,3,5): continue
            p=b.new_page(viewport={'width':w,'height':800}); p.goto('file:///'+os.path.join(here,'demo.html').replace(os.sep,'/')+f'?s={n}'); p.wait_for_timeout(300)
            over=p.evaluate('document.documentElement.scrollWidth-window.innerWidth'); print(n,kho,'tràn ngang',over)
            p.locator('.wrap').screenshot(path=os.path.join(here,f'{n}-{name}-{kho}.png')); p.close()
    b.close()
