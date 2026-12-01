from lib24 import *
for u in ('uat31.head.qc', 'uat31.head.qa', 'uat31.head.pr', 'uat31.s2.qc.pass', 'uat31.s2.qc.fail1', 'approver.test1', 'user.a.test'):
    try:
        c = U(u)
    except SystemExit:
        print(u, 'login failed'); continue
    code, d, t = attempt(c, 'POST', '/training/activities', {'kind': 'UNPLANNED', 'kindReason': 'OTHER', 'trainingTitle': 'RUN24 probe organizer ' + u})
    print(u, code, (d or {}).get('departmentName') if code == 200 else t[:80])
