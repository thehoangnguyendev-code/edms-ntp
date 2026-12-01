from lib24 import *
aid = new_activity('probe approvers')
r = admin.call('GET', f'/training/activities/{aid}/eligible-approvers?step=CONTENT_APPROVE&limit=50')
rows = r.get('data', r)
print([(x.get('username'), x.get('fullName'), x.get('department')) for x in rows][:30])
attempt(admin, 'POST', f'/training/activities/{aid}/cancel', {'version': get(aid)['version'], 'reason': 'RUN24 probe', 'signatureToken': sign(admin)})
