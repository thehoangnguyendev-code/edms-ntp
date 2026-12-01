"""DEV only (2026-11-29): screenshots of the SOP alignment: Legacy Import (training chosen for each revision), Document Properties (effective date rules), the periodic review (record, banner, plan).
DEVPW from the environment. Documents are the ones e2e_sop_alignment.py created ("RUN29S import ..."). Nothing is deleted."""
import os, re, subprocess, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens')
BASE = 'http://localhost:3000'
PW = os.environ['DEVPW']


def sql(q):
    out = subprocess.run(['docker', 'exec', '-i', 'eqms-postgres', 'psql', '-U', 'eqms', '-d', 'eqms-database', '-t', '-A', '-F', '|', '-c', q], capture_output=True, text=True, encoding='utf-8').stdout.strip()
    return [r.split('|') for r in out.splitlines() if r.strip()]


doc = sql("select id, document_number from documents where document_name like 'RUN29S import %' order by created_at desc limit 1")[0]
sql(f"update documents set review_date = current_date - 12 where id = '{doc[0]}'")


def login(browser, username):
    pg = browser.new_context(viewport={'width': 1600, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto(BASE + '/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', username)
    pg.fill('input[name=password]', PW)
    pg.get_by_role('button', name='Sign In').click()
    pg.wait_for_timeout(6000)
    for word in ('English', 'Tiếng Anh'):
        if pg.get_by_text(word, exact=True).count():
            pg.get_by_text(word, exact=True).first.click()
            pg.wait_for_timeout(1500)
            break
    return pg


def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name + '.png'))
    print('shot', name, flush=True)


with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = login(br, 'admin')

    # Legacy Import: the revision section with the choice and the people without an account
    pg.goto(BASE + '/documents/all/legacy-import', wait_until='domcontentloaded')
    pg.wait_for_timeout(5000)
    try:
        pg.get_by_role('tab', name=re.compile('Revision History')).click()
        pg.wait_for_timeout(1500)
        box = pg.get_by_placeholder('e.g. 4.0.0').first
        box.fill('2.0.0')
        pg.get_by_role('button', name='Generate Sections').first.click()
        pg.wait_for_timeout(2500)
        pg.get_by_text('Training of this revision').first.scroll_into_view_if_needed()
        pg.wait_for_timeout(500)
        shot(pg, 'E01-legacy-import-training-choice')
        pg.get_by_text('Choose', exact=True).first.click()
        pg.wait_for_timeout(600)
        pg.get_by_text('Training was held, the paper record is here').first.click()
        pg.wait_for_timeout(1500)
        pg.get_by_text('Training Number (if any)').first.scroll_into_view_if_needed()
        shot(pg, 'E02-legacy-import-held')
    except Exception as e:
        print('legacy form not captured:', str(e)[:150])

    # Document Properties: the effective date rules
    pg.goto(BASE + '/documents/administration/properties', wait_until='domcontentloaded')
    pg.wait_for_timeout(5000)
    try:
        pg.get_by_text('Numbering & Effective Date', exact=True).first.click()
        pg.wait_for_timeout(1500)
        pg.get_by_text('Effective date — revision with training', exact=False).first.scroll_into_view_if_needed(timeout=8000)
        pg.wait_for_timeout(500)
    except Exception as e:
        print('properties scroll:', str(e)[:100])
    shot(pg, 'E03-document-properties-effective-date')
    pg.context.close()

    pg = login(br, 'dco.test1')
    pg.goto(BASE + f'/documents/{doc[0]}', wait_until='domcontentloaded')
    pg.wait_for_timeout(6000)
    shot(pg, 'E04-document-overdue-banner-and-record-button')
    try:
        pg.get_by_role('button', name='Record Periodic Review').first.click()
        pg.wait_for_timeout(1200)
        shot(pg, 'E05-record-periodic-review-dialog')
    except Exception as e:
        print('review dialog not captured:', str(e)[:150])
    import datetime
    yesterday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
    pg.goto(BASE + f'/documents/all?reviewTo={yesterday}', wait_until='domcontentloaded')
    pg.wait_for_timeout(6000)
    shot(pg, 'E06-all-documents-review-date-filter')
    br.close()
