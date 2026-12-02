"""Isolated clone only: previews the three SOP.0001 list templates with their filters (the body of the preview is the criteria itself)."""
import sys, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
import api; api.BASE = 'http://localhost:5100/api'
sys.stdout.reconfigure(encoding='utf-8')
c = api.Client('admin')
for code, fields, filters, sort in (
  ('RPT.0040', ['documentName','documentNumber','revision','status','author','coAuthors','effectiveDate','validUntil'], {'status':'ACTIVE'}, 'documentNumber'),
  ('RPT.0041', ['documentNumber','documentName','revision','department','author','owner','reviewDate','reviewStatus','daysToReview'], {'reviewWithinDays': '92'}, 'reviewDate'),
  ('RPT.0042', ['copyNumber','documentNumber','documentTitle','revisionNumber','status','recipient','distributedAt','expiryDate','recalledAt'], {}, 'copyNumber')):
    d = c.call('GET', f'/reports/templates/{code}/configuration')
    st, payload = c.call('POST', f'/reports/templates/{code}/preview', {'version': d.get('approvedVersion') or d.get('definitionVersion') or 1, 'fields': fields, 'filters': filters, 'sortBy': sort, 'direction': 'asc'}, raw=True)
    pv = json.loads(payload) if payload else {}
    print(code, d.get('displayName'), '| preview', st, '| pagination', pv.get('pagination'))
    if st != 200: print('  ', payload[:200]); continue
    for r in (pv.get('rows') or [])[:4]: print('    ', r)
