"""DEV only (2026-11-29): Periodic Review Cycle (Months) of a Document Type filled into a new document, and the Document Review reminders set in Document Properties.
The password comes from DEVPW (never written). Records are titled "RUN29 ...". Nothing is deleted.   Run:  DEVPW=... python e2e_review_cycle.py"""
import os, sys, json, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt, results   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_review_cycle.json')
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
stamp = time.strftime('%H%M%S')
EXPECT = {'SMF': 24, 'QMA': 24, 'VMP': 12, 'CCS': 12, 'SOP': 36, 'COP': 24, 'PRO': 120, 'URS': 120}
EMPTY = ['SPC', 'WOR', 'INS', 'FRM', 'MAP', 'APD', 'GUI', 'QTA', 'REP', 'REC', 'TRN', 'CCR']

step('1. The cycles of the Document Types')
types = {t['shortCode']: t for t in admin.call('GET', '/documents/administration/document-types')}
for code, months in EXPECT.items():
    check(f'1.1 {code}: {months} months', types[code].get('periodicReviewCycleMonths') == months, types[code].get('periodicReviewCycleMonths'))
check('1.2 the types with no fixed cycle are empty', all(types[c].get('periodicReviewCycleMonths') is None for c in EMPTY), {c: types[c].get('periodicReviewCycleMonths') for c in EMPTY})

step('2. A new document gets the cycle of its type; the officer can change it')
def new_doc(code, cycle=None):
    body = {'documentName': f'RUN29 {code} {stamp}', 'documentType': types[code]['name'], 'businessUnit': 'Quality Unit', 'department': 'Quality Control', 'author': admin.user['id'], 'language': 'English',
            'description': 'RUN29', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []}
    if cycle:
        body['periodicReviewCycle'] = cycle
    return admin.call('POST', '/documents', body)
def cycle_of(doc):
    r = sql(f"select periodic_review_cycle from documents where id = '{doc['id']}'")
    return int(r[0][0]) if r and r[0][0] else None
d = new_doc('SOP')
check('2.1 an SOP without a cycle gets 36 months', cycle_of(d) == 36, cycle_of(d))
d = new_doc('SOP', 18)
check('2.2 a cycle the officer typed is kept (18)', cycle_of(d) == 18, cycle_of(d))
d = new_doc('GUI')
check('2.3 a type with no cycle leaves it empty', cycle_of(d) is None, cycle_of(d))

step('3. The Admin sets the cycle of a type')
t = [x for x in admin.call('GET', '/documents/administration/document-types/page?search=Guideline&limit=10')['data'] if x['shortCode'] == 'GUI'][0]
body = {'name': t['name'], 'shortCode': t['shortCode'], 'currentSequence': t['currentSequence'], 'description': t.get('description'), 'isActive': True, 'nameFormatId': t.get('nameFormatId'),
        'iconLabel': t.get('iconLabel'), 'iconColor': t.get('iconColor'), 'periodicReviewCycleMonths': 60}
code, data, text = attempt(admin, 'PUT', f"/documents/administration/document-types/{t['id']}", body)
check('3.1 GUI set to 60 months', code == 200 and data.get('periodicReviewCycleMonths') == 60, (code, text[:200]))
check('3.2 0 months is refused', attempt(admin, 'PUT', f"/documents/administration/document-types/{t['id']}", dict(body, periodicReviewCycleMonths=0))[0] >= 400)
check('3.3 a new GUI document gets 60', cycle_of(new_doc('GUI')) == 60)
t = [x for x in admin.call('GET', '/documents/administration/document-types/page?search=Guideline&limit=10')['data'] if x['shortCode'] == 'GUI'][0]
body['currentSequence'] = t['currentSequence']
body['periodicReviewCycleMonths'] = None
code, data, text = attempt(admin, 'PUT', f"/documents/administration/document-types/{t['id']}", body)
check('3.4 the cycle can be emptied again', code == 200 and data.get('periodicReviewCycleMonths') is None, (code, text[:200]))

step('4. The reminders in Document Properties')
cfg = admin.call('GET', '/settings/system/document-properties')
original = cfg.get('periodicReviewReminders')
mine = dict(cfg, periodicReviewReminders=[{'value': 3, 'unit': 'MONTHS'}, {'value': 7, 'unit': 'DAYS'}, {'value': 1, 'unit': 'DAYS'}])
code, data, text = attempt(admin, 'PUT', '/settings/system/document-properties', mine)
check('4.1 the three milestones (3 months, 7 days, 1 day) are saved', code == 200 and [r['value'] for r in data['periodicReviewReminders']] == [3, 7, 1], (code, text[:200]))
for name, bad in (('a unit that does not exist', [{'value': 3, 'unit': 'YEARS'}]), ('zero', [{'value': 0, 'unit': 'DAYS'}]), ('too many months', [{'value': 40, 'unit': 'MONTHS'}]),
                  ('the same milestone twice', [{'value': 7, 'unit': 'DAYS'}, {'value': 7, 'unit': 'DAYS'}]), ('eleven milestones', [{'value': n, 'unit': 'DAYS'} for n in range(1, 12)])):
    check(f'4.2 refused: {name}', attempt(admin, 'PUT', '/settings/system/document-properties', dict(cfg, periodicReviewReminders=bad))[0] >= 400)
code, data, text = attempt(admin, 'PUT', '/settings/system/document-properties', dict(cfg, periodicReviewReminders=[]))
check('4.3 an empty list is allowed (no reminder before the date)', code == 200 and data['periodicReviewReminders'] == [], (code, text[:200]))
code, data, text = attempt(admin, 'PUT', '/settings/system/document-properties', mine)
check('4.4 the default milestones are put back', code == 200 and len(data['periodicReviewReminders']) == 3, (code, text[:200]))
code, data, text = attempt(U('uat31.head.qc'), 'PUT', '/settings/system/document-properties', mine)
check('4.5 a person without the permission cannot change them', code in (401, 403), code)

lib31.finish('e2e_review_cycle')
