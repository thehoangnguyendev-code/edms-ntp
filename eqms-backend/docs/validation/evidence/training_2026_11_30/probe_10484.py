import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, attempt
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin')
line = 'aabf7b04-12a2-4eb4-be8c-6cfc5f93e9ef'
ctx = admin.call('GET', f'/training/impact-lines/{line}')
print('context ok; effective matrix:', ctx.get('effectiveMatrix'), '| activity:', ctx.get('activityId'), ctx.get('trainingNumber'))
pos = admin.call('GET', f'/training/impact-lines/{line}/positions?limit=3&sortBy=name')['data']
print('positions:', [p['name'] for p in pos])
code, d, text = attempt(admin, 'POST', f'/training/impact-lines/{line}/assessment', {'outcome': 'TRAINING_NEEDED', 'positionIds': [pos[1]['id']]})
print('assess ->', code, text[:300])
