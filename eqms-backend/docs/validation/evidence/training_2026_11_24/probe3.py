from lib24 import *
S = load()
aid = S['t2b']['aid']
a = get(aid)
print(a['status'], a['version'], a.get('attendanceSentAt'), [(s['sessionNo'], s['status'], s.get('heldOn')) for s in a['sessions']])
print(attempt(admin, 'POST', f'/training/activities/{aid}/send-attendance-list', {'version': a['version'], 'signatureToken': sign(admin)}))
