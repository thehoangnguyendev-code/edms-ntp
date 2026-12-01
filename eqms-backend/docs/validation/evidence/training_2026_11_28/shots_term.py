"""DEV only (2026-11-29): screenshots of the copy 'For only information' in the Training Materials of an activity. DEVPW from the environment."""
import os
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens')
BASE = 'http://localhost:3000'
PW = os.environ['DEVPW']
with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = br.new_context(viewport={'width': 1700, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto(BASE + '/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', 'admin'); pg.fill('input[name=password]', PW)
    pg.get_by_role('button', name='Sign In').click(); pg.wait_for_timeout(6000)
    pg.goto(BASE + '/training-management/activities/68004566-61fa-4515-9a94-ba25450946a2', wait_until='domcontentloaded'); pg.wait_for_timeout(6000)
    for name in ('Training Materials', 'Materials'):
        try:
            pg.get_by_role('tab', name=name).click(); pg.wait_for_timeout(2500); break
        except Exception as e:
            print('tab', name, str(e)[:60])
    pg.screenshot(path=os.path.join(OUT, 'T5-training-materials-copy-for-only-information.png'))
    print('shot')
    br.close()
