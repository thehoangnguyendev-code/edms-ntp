"""Isolated clone only (2026-12-02): the two yearly/monthly lists of SOP.0001 as report templates, made through the same API as the Report Template screen, then run as a preview:
the list of Effective documents with the eight columns of SOP.0001 5.3.3 (name, number, revision, status, author, co-authors, effective date, valid-until date), the review plan (APD.0001: documents whose next
periodic review falls within the coming 3 months) and the list of all controlled copies. DEVPW is the throwaway password of the clone."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
import api
api.BASE = 'http://localhost:5100/api'
sys.stdout.reconfigure(encoding='utf-8')
c = api.Client('admin')
roles = c.call('GET', '/reports/templates/roles')
dco = [r for r in roles if 'DCO' in (r['code'] or '') or 'DCO' in r['name'] or 'Document Control' in r['name']]
print('roles for Document Control:', [(r['code'], r['name']) for r in dco][:6])
admin_role = next(r for r in roles if r['code'] == 'ADMINISTRATOR')
scopes = [{'roleId': r['id'], 'scope': 'SYSTEM'} for r in (dco[:2] + [admin_role])]


def field(code, required=False): return {'code': code, 'allowed': True, 'defaultSelected': True, 'required': required}


FMT = c.call('GET', '/reports/name-formats')['data']
FMT = next(f for f in FMT if f['active'])   # the one active format; its input part takes the topic (the key is the position of the part)
INPUT_ORDER = str(next(i for i, part in enumerate(FMT['parts'], start=1) if part['type'] == 'INPUT'))


def make(name, description, source, fields, filters, sort):
    body = {'version': None, 'sourceCode': source, 'displayName': FMT['example'], 'nameFormatId': FMT['id'], 'nameValues': {INPUT_ORDER: name}, 'description': description, 'active': True, 'formats': ['PDF', 'XLSX', 'CSV'],
            'fields': [field(code, required) for code, required in fields], 'roleScopes': scopes, 'reason': 'SOP.0001 duty list', 'layout': None, 'signatureToken': c.call('POST', '/auth/verify-signature', {'username': 'admin', 'password': os.environ['DEVPW']})['signatureToken'], 'gmpUse': False}
    code, payload = c.call('POST', '/reports/templates', body, raw=True)
    data = json.loads(payload) if payload else {}
    print(name, '->', code, (data.get('code') or str(payload[:200])))
    if code not in (200, 201): return None
    tcode = data['code']
    code, payload = c.call('POST', f'/reports/templates/{tcode}/preview', {'criteria': {'version': data.get('version', 1), 'fields': [f[0] for f in fields], 'filters': filters, 'sortBy': sort, 'direction': 'asc'}}, raw=True)
    pv = json.loads(payload) if payload else {}
    rows = pv.get('rows') or pv.get('data') or []
    print('  preview', code, 'rows:', pv.get('total', len(rows)), 'columns:', pv.get('columns') or pv.get('headers'))
    for r in rows[:3]: print('   ', r)
    return tcode


NAME, NUM = ('documentName', True), ('documentNumber', True)
eff = make('Effective Document List (SOP.0001 5.3.3)', 'The yearly list of Effective documents: name, number, revision, status, author, co-authors, effective date and valid-until date.', 'DOCUMENT_STATUS',
           [('documentName', True), ('documentNumber', True), ('revision', False), ('status', False), ('author', False), ('coAuthors', False), ('effectiveDate', False), ('validUntil', False)], {'status': 'ACTIVE'}, 'documentNumber')
plan = make('Document Review Plan (APD.0001)', 'The documents whose next periodic review falls within the coming 3 months, for the review plan of Document Control (SOP.0001 5.3.6).', 'DOCUMENT_STATUS',
            [('documentNumber', True), ('documentName', True), ('revision', False), ('department', False), ('author', False), ('owner', False), ('reviewDate', False), ('reviewStatus', False), ('daysToReview', False)], {'reviewWithinDays': 92}, 'reviewDate')
cc = make('All Controlled Copies (SOP.0001 5.3.4)', 'The list of all controlled copies for the monthly check of Document Control.', 'CONTROLLED_COPIES',
          [('copyNumber', True), ('documentNumber', True), ('documentTitle', False), ('revisionNumber', False), ('status', False), ('recipient', False), ('distributedAt', False), ('expiryDate', False), ('recalledAt', False)], {}, 'copyNumber')
json.dump({'effective': eff, 'plan': plan, 'copies': cc}, open(os.path.join(HERE, 'templates_state.json'), 'w'))
