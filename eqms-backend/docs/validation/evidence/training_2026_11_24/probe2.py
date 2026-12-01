from lib24 import *
r = admin.call('GET', '/training/assessments/approved?limit=50')
rows = r.get('data', r) if isinstance(r, dict) else r
for x in rows: print({k: x.get(k) for k in ('id', 'code', 'name', 'kind', 'status', 'revisionNumber')})
