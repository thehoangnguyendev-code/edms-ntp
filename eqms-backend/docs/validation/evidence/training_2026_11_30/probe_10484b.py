import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin')
dept = '23111111-1111-1111-1111-111111111111'
for label, q in (('no filters', ''), ('needs=ASSESSABLE', '&needs=ASSESSABLE'), ('status=OPEN', '&status=OPEN'), ('status=PENDING', '&status=PENDING')):
    r = admin.call('GET', f'/training/document-impact-assessments?limit=20&search=SOP.10484&departmentId={dept}{q}')
    rows = r['data']
    print(f'{label:18} rows={len(rows)}', [(x['documentNumber'], x.get('impactStatus'), x.get('nextAction'), x.get('activityStatus')) for x in rows][:2])
