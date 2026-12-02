"""Creates the three Document Control lists of SOP.0001 as report templates, has them approved by a second person, and runs each one once (XLSX and PDF) to prove them.
  1. Effective Document List (SOP.0001 5.3.3, yearly): name, number, revision, status, author, co-authors, effective date, valid-until date; filtered on the status Effective.
  2. Document Review Plan (APD.0001, SOP.0001 5.3.6): the documents whose next periodic review falls within the next 3 months (92 days), the overdue ones included.
  3. All Controlled Copies (SOP.0001 5.3.4, monthly).
The templates are written through the same API as the Report Template screen (the e-signature of each creation is the creator's). The roles that may run them are the Document Control ones (a business choice:
change ROLE_CODES for another profile). Safe to run again: a template whose name exists is not made twice.

  DEVPW=<password of the creator>  [DEVPW_APPROVER=<password of the approver, if different>]  python create_report_templates.py <api base> <creator> <approver> <output folder>
  e.g.   python create_report_templates.py http://localhost:5100/api admin approver.test1 out
The creator needs reports.definition.manage; the approver needs reports.definition.approve and must be another person."""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
import api
BASE, CREATOR, APPROVER, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
api.BASE = BASE
sys.stdout.reconfigure(encoding='utf-8')
os.makedirs(OUT, exist_ok=True)
PW, PW2 = os.environ['DEVPW'], os.environ.get('DEVPW_APPROVER') or os.environ['DEVPW']
ROLE_CODES = ['DCO', 'DOCUMENT_CONTROLLER', 'ADMINISTRATOR']

c = api.Client(CREATOR)
ap = api.Client(APPROVER)
sign = lambda who, pw: who.call('POST', '/auth/verify-signature', {'username': who.user['username'], 'password': pw})['signatureToken']
roles = {r['code']: r for r in c.call('GET', '/reports/templates/roles')}
scopes = [{'roleId': roles[code]['id'], 'scope': 'SYSTEM'} for code in ROLE_CODES if code in roles]
print('roles that may run them:', [code for code in ROLE_CODES if code in roles])
fmt = next(f for f in c.call('GET', '/reports/name-formats')['data'] if f['active'])
order = str(next(i for i, part in enumerate(fmt['parts'], start=1) if part['type'] == 'INPUT'))
def find(name):
    rows = c.call('GET', '/reports/templates/configuration', None) if False else c.call('GET', '/reports/templates/configuration?search=' + name.replace(' ', '%20') + '&page=1')
    return {r['displayName']: r['code'] for r in rows.get('data', [])}


def field(code, required=False): return {'code': code, 'allowed': True, 'defaultSelected': True, 'required': required}


TEMPLATES = [
    ('effective', 'Effective Document List', 'The yearly list of Effective documents (SOP.0001 5.3.3): name, number, revision, status, author, co-authors, effective date and valid-until date.', 'DOCUMENT_STATUS',
     [('documentName', True), ('documentNumber', True), ('revision', False), ('status', False), ('author', False), ('coAuthors', False), ('effectiveDate', False), ('validUntil', False)],
     {'status': 'ACTIVE'}, 'documentNumber'),
    ('plan', 'Document Review Plan', 'The documents whose next periodic review falls within the next 3 months, overdue ones included, for the review plan of Document Control (SOP.0001 5.3.6, APD.0001).', 'DOCUMENT_STATUS',
     [('documentNumber', True), ('documentName', True), ('revision', False), ('documentType', False), ('department', False), ('author', False), ('owner', False), ('reviewDate', False), ('reviewStatus', False), ('daysToReview', False)],
     {'reviewWithinDays': '92'}, 'reviewDate'),
    ('copies', 'All Controlled Copies', 'The list of all controlled copies for the monthly check of Document Control (SOP.0001 5.3.4).', 'CONTROLLED_COPIES',
     [('copyNumber', True), ('documentNumber', True), ('documentTitle', False), ('revisionNumber', False), ('status', False), ('purpose', False), ('recipient', False), ('distributedAt', False), ('expiryDate', False), ('recalledAt', False)],
     {}, 'copyNumber'),
]
state = {}
for key, name, description, source, fields, filters, sort in TEMPLATES:
    shown = fmt['example'].replace('<' + next(p['inputLabel'] for p in fmt['parts'] if p['type'] == 'INPUT') + '>', name)
    existing = find(name)
    if shown in existing:
        state[key] = existing[shown]; print('exists', shown, existing[shown]); continue
    body = {'version': None, 'sourceCode': source, 'displayName': fmt['example'], 'nameFormatId': fmt['id'], 'nameValues': {order: name}, 'description': description, 'active': True, 'formats': ['PDF', 'XLSX', 'CSV'],
            'fields': [field(code, required) for code, required in fields], 'roleScopes': scopes, 'reason': 'Document Control list of SOP.0001', 'layout': None, 'signatureToken': sign(c, PW), 'gmpUse': False}
    code, payload = c.call('POST', '/reports/templates', body, raw=True)
    if code not in (200, 201): raise SystemExit(f'create {name}: {code} {payload[:200]}')
    data = json.loads(payload); tcode = data['code']; state[key] = tcode
    detail = c.call('GET', f'/reports/templates/{tcode}/configuration'); version = detail.get('definitionVersion') or 1
    c.call('POST', f'/reports/templates/{tcode}/submit', {'version': version, 'note': 'Document Control list of SOP.0001'})
    ap.call('POST', f'/reports/templates/{tcode}/approve', {'version': version, 'reason': 'Approved for use', 'signatureToken': sign(ap, PW2)})
    print('created and approved', data['displayName'], tcode)
json.dump(state, open(os.path.join(OUT, 'templates.json'), 'w'))

# ---- prove each one without storing anything: the server's own PDF of the template, and the rows (all pages, up to 600) as a workbook
import openpyxl
for key, name, description, source, fields, filters, sort in TEMPLATES:
    tcode = state[key]
    detail = c.call('GET', f'/reports/templates/{tcode}/configuration')
    criteria = {'version': detail.get('approvedVersion') or detail.get('definitionVersion') or 1, 'fields': [f[0] for f in fields], 'filters': filters, 'sortBy': sort, 'direction': 'asc'}
    status, pdf = c.call('POST', f'/reports/templates/{tcode}/preview-pdf', {'criteria': criteria, 'title': name}, raw=True)
    path = os.path.join(OUT, f'{key}-{tcode}.pdf'); open(path, 'wb').write(pdf) if status == 200 else print('pdf refused', status, pdf[:160])
    print(f'{tcode} {name}: PDF {status} {len(pdf)} bytes')
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = name[:30]; total = 0; page = 1
    while True:
        st, payload = c.call('POST', f'/reports/templates/{tcode}/preview?page={page}', criteria, raw=True)
        pv = json.loads(payload)
        rows = pv['rows']
        if page == 1: ws.append(rows[0])
        for row in rows[1:]: ws.append(row)
        total += len(rows) - 1
        if page >= pv['pagination']['totalPages'] or total >= 600: break
        page += 1
    wb.save(os.path.join(OUT, f'{key}-{tcode}.xlsx')); print(f'   workbook: {total} rows of {pv["pagination"]["total"]}')
