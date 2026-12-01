import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin'); dept = '23111111-1111-1111-1111-111111111111'
for num in ('SOP.10506', 'SOP.10507'):
    for label, q in (('no filter', ''), ('needs=ASSESSABLE', '&needs=ASSESSABLE'), ('status=PENDING', '&status=PENDING')):
        rows = admin.call('GET', f'/training/document-impact-assessments?limit=20&search={num}&departmentId={dept}{q}')['data']
        print(num, f'{label:17}', [(x.get('impactStatus'), x.get('nextAction'), x.get('activityStatus'), x.get('requiredCount')) for x in rows])
