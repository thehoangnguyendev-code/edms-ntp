"""DEV only (2026-11-28): a revision of a document that does not require training has no Training Information tab; one that requires it keeps the tab. The password comes from DEVPW."""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check
from playwright.sync_api import sync_playwright
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
stamp = time.strftime('%H%M%S')


def revision(name, requires):
    body = {'documentName': f'RUN28 tab {name} {stamp}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Control', 'author': admin.user['id'],
            'language': 'English', 'requiresTraining': requires, 'trainingPeriodDays': 14 if requires else None, 'reasonForSkippingTraining': None if requires else 'RUN28 no training needed',
            'description': 'RUN28', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []}
    doc = admin.call('POST', '/documents', body)
    return admin.call('POST', f"/documents/{doc['id']}/revisions", {})['id']


no, yes = revision('no', False), revision('yes', True)
with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = br.new_context(viewport={'width': 1700, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto('http://localhost:3000/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', 'admin')
    pg.fill('input[name=password]', os.environ['DEVPW'])
    pg.get_by_role('button', name='Sign In').click()
    pg.wait_for_timeout(6000)
    for label, rid, expect in (('no-training', no, False), ('training', yes, True)):
        for path in (f'/documents/revisions/{rid}', f'/documents/revisions/edit/{rid}'):
            pg.goto('http://localhost:3000' + path, wait_until='domcontentloaded')
            pg.wait_for_timeout(6000)
            tabs = [t.inner_text() for t in pg.get_by_role('tab').all()] or [t.inner_text() for t in pg.locator('button').all() if t.inner_text().strip() in ('General Information', 'Training Information', 'Reviewers')]
            has = any('Training Information' in t for t in tabs) or pg.get_by_text('Training Information', exact=True).count() > 0
            check(f'{label}: {path} has the Training Information tab = {expect}', has == expect, (has, tabs[:12]))
            if path.endswith(rid) and 'edit' not in path:
                pg.screenshot(path=os.path.join(HERE, 'screens', f'revision-{label}.png'))
    br.close()
