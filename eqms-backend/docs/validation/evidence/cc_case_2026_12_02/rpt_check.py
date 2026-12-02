import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql
admin = U('admin'); T = json.load(open(os.path.join(HERE, '..', 'dc_duties_2026_12_02', 'files_dev', 'templates.json')))['copies']
crit = {'version': admin.call('GET', f'/reports/templates/{T}/configuration').get('approvedVersion') or 1, 'fields': ['copyNumber', 'documentNumber', 'revisionNumber', 'status', 'purpose', 'recipient', 'distributedAt', 'expiryDate', 'recalledAt'], 'filters': {}, 'sortBy': 'copyNumber', 'direction': 'asc'}
found = []
for page in range(1, 60):
    c, payload = admin.call('POST', f'/reports/templates/{T}/preview?page={page}', crit, raw=True)
    rows = json.loads(payload)['rows']
    found += [r for r in rows[1:] if str(r[0]).startswith('CC.SOP.7219')]
    if found and not any(str(r[0]).startswith('CC.SOP.7219') for r in rows[1:]): break
    if page % 10 == 0: print('page', page, rows[1][0], flush=True)
print(len(found), 'rows of SOP.7219'); print(rows[0])
for r in found: print(r)
print(sql("select controlled_copy_number, revision_number, status, usage_purpose, recalled_at, obsolete_reason from controlled_copies where document_number='SOP.7219' order by created_at"))
