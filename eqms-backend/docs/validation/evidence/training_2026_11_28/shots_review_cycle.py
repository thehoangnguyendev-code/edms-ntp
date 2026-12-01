"""DEV only (2026-11-29): screenshots of Document Review (Document Properties), the cycle in Document Types and the cycle filled into a new document. DEVPW from the environment."""
import os, re
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens')
BASE = 'http://localhost:3000'
PW = os.environ['DEVPW']

with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto(BASE + '/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', 'admin')
    pg.fill('input[name=password]', PW)
    pg.get_by_role('button', name='Sign In').click()
    pg.wait_for_timeout(6000)
    for word in ('English', 'Tiếng Anh'):
        if pg.get_by_text(word, exact=True).count():
            pg.get_by_text(word, exact=True).first.click()
            pg.wait_for_timeout(1500)
            break

    pg.goto(BASE + '/documents/administration/properties', wait_until='domcontentloaded')
    pg.wait_for_timeout(5000)
    pg.get_by_text('Reminders before the review date').first.scroll_into_view_if_needed()
    pg.wait_for_timeout(800)
    pg.screenshot(path=os.path.join(OUT, 'R01-document-properties-document-review.png'))

    pg.goto(BASE + '/documents/administration/document-types', wait_until='domcontentloaded')
    pg.wait_for_timeout(5000)
    pg.screenshot(path=os.path.join(OUT, 'R02-document-types-review-cycle.png'))

    pg.goto(BASE + '/documents/all/new', wait_until='domcontentloaded')
    pg.wait_for_timeout(5000)
    for label, name in (('Standard Operating Procedure', 'R03-new-document-sop-36'), ('Guideline', 'R04-new-document-guideline-empty')):
        pg.get_by_text('Select document type...').first.click()
        pg.wait_for_timeout(600)
        pg.get_by_text(re.compile(label)).first.click()
        pg.wait_for_timeout(1200)
        pg.get_by_label(re.compile('Periodic Review Cycle')).first.scroll_into_view_if_needed() if pg.get_by_label(re.compile('Periodic Review Cycle')).count() else None
        pg.screenshot(path=os.path.join(OUT, name + '.png'))
        # choose again for the next type
        pg.get_by_text(re.compile(label)).first.click()
        pg.wait_for_timeout(500)
    br.close()
print('done')
