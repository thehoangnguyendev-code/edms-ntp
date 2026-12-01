"""DEV only (2026-11-28): screenshots of the new process (Distribution List, Document Impact Assessment by department, list of people, Training Tests, the training and the revision).
Reads state_d.json written by e2e_distribution.py. The password comes from DEVPW (never written). One login for each account."""
import os, sys, json, re
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright

PW = os.environ['DEVPW']
OUT = os.path.join(HERE, 'screens')
os.makedirs(OUT, exist_ok=True)
st = json.load(open(os.path.join(HERE, 'state_d.json')))
BASE = 'http://localhost:3000'
done = []


def login(browser, username):
    ctx = browser.new_context(viewport={'width': 1600, 'height': 1000})
    pg = ctx.new_page()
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


def shot(pg, name, path=None, tab=None, wait=5000, full=False):
    if path:
        pg.goto(BASE + path, wait_until='domcontentloaded')
        pg.wait_for_timeout(wait)
    if tab:
        loc = pg.get_by_role('tab', name=tab)
        if loc.count() == 0:
            loc = pg.get_by_text(tab, exact=True)
        loc.first.click()
        pg.wait_for_timeout(2500)
    f = os.path.join(OUT, name + '.png')
    pg.screenshot(path=f, full_page=full)
    done.append(f)
    print('shot', name, flush=True)


with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = login(br, 'admin')
    shot(pg, 'D01-new-document-distribution-tab', '/documents/all/new', tab='Distribution List')
    shot(pg, 'D02-document-detail-distribution-tab', f"/documents/{st['documentId']}", tab='Distribution List')
    shot(pg, 'D03-revision-distribution-list-pending-training', f"/documents/revisions/{st['revisionId']}", tab='Distribution List')
    shot(pg, 'D04-document-impact-assessment-admin', '/training-management/document-impact-assessment')
    shot(pg, 'D05-training-tests-library', '/training-management/tests')
    shot(pg, 'D06-activity-completed-by-document-control', f"/training-management/activities/{st['activityB']}")
    shot(pg, 'D07-revision-ready-for-publishing', f"/documents/revisions/{st['revisionB']}", tab='Distribution List')
    pg.context.close()

    pg = login(br, 'uat31.head.qc')
    pg.goto(BASE + '/training-management/document-impact-assessment', wait_until='domcontentloaded')
    pg.wait_for_timeout(6000)
    shot(pg, 'D08-head-qc-impact-assessment-list')
    try:
        pg.locator('input[placeholder*="Search document"]:visible').first.fill(st['number'])
        pg.wait_for_timeout(3000)
        shot(pg, 'D08b-head-qc-filtered-to-the-document')
        row = pg.locator('tr', has_text=st['number']).first
        row.get_by_role('button').last.click()
        pg.wait_for_timeout(1000)
        shot(pg, 'D09-head-qc-row-menu')
        for label in ('People to Be Trained', 'Send the List of People', 'View People to Be Trained'):
            if pg.get_by_text(label, exact=True).count():
                pg.get_by_text(label, exact=True).first.click()
                pg.wait_for_timeout(3000)
                shot(pg, 'D10-head-qc-list-of-people-dialog')
                break
    except Exception as e:     # a screenshot must not stop the others
        print('row menu not captured:', str(e)[:120])
    pg.context.close()
    br.close()
print(json.dumps(done, indent=1))
