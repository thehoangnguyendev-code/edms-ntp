import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin'); dept = '23111111-1111-1111-1111-111111111111'
r = admin.call('GET', f'/training/document-impact-assessments?waitingForMe=true&limit=1&departmentId={dept}')
print('sidebar count (waitingForMe) total =', r['pagination']['total'])
for num in ('SOP.10484', 'SOP.10506', 'SOP.10604'):
    rows = admin.call('GET', f'/training/document-impact-assessments?waitingForMe=true&limit=5&departmentId={dept}&search={num}')['data']
    print(num, 'counted:', bool(rows), [(x.get('impactStatus'), x.get('nextAction')) for x in rows])
nav = admin.call('GET', '/navigation/task-counts') if False else None
