"""DEV only (2026-11-30): Controlled Copy request and the training of the people named (a warning, not a block). Password from DEVPW (never written). Run:  DEVPW=... python e2e_cc_training.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_cc_training.json')
dco, admin = U('dco.test1'), U('admin')
did = sql("select id from documents where document_number='SOP.7219'")[0][0]
a, b = admin.user['id'], U('user.a.test').user['id']


def body(people, extra=None):
    d = {'documentId': did, 'documentNumber': 'SOP.7219', 'distributionMode': 'internal', 'distributionScope': 'individual',
         'recipientIds': people, 'recipients': [{'recipientType': 'USER', 'recipientUserId': p, 'quantity': 1} for p in people]}
    d.update(extra or {})
    return d


step('1. the warning before the signature')
code, d, text = attempt(dco, 'POST', '/controlled-copies/training-warning', body([a, b]))
names = [p['fullName'] for p in d] if isinstance(d, list) else []
check('1.1 only the person who is not trained is named (the trained one is not)', code == 200 and names == ['User A (DCO Test)'], (code, text[:300]))
check('1.2 the reason is the code MISSING', isinstance(d, list) and d and d[0]['status'] == 'MISSING', d)
code, d, text = attempt(dco, 'POST', '/controlled-copies/training-warning', body([a]))
check('1.3 nobody is named when everyone is trained', code == 200 and d == [], (code, text[:200]))
code, d, text = attempt(dco, 'POST', '/controlled-copies/training-warning', body([]))
check('1.4 an empty list is answered with an empty list', code == 200 and d == [], (code, text[:200]))

step('2. the request is not blocked, and says so in the Audit Trail')
code, d, text = attempt(dco, 'POST', '/controlled-copies', body([a, b], {'reason': 'RUN30 training check', 'purpose': 'RUN30', 'usagePurpose': 'READ_AND_COMPLY', 'signatureToken': sign(dco),
                                                                    'quantity': 2, 'copies': 2}))
check('2.1 the request with an untrained person is accepted', code == 200, (code, text[:400]))
rows = sql("select a.entity_name, c.field_name, c.new_value from audit_logs a join audit_log_changes c on c.audit_log_id = a.id where a.action='REQUEST' and c.field_name in ('Recipients Not Trained','Training Status') order by a.created_at desc limit 4")
check('2.2 the batch row names who is not trained', any(r[1] == 'Recipients Not Trained' and 'User A' in r[2] for r in rows), rows)
check('2.3 the copy row of the untrained person says so, the trained one has none', sum(1 for r in rows if r[1] == 'Training Status') == 1, rows)
finish('cc_training')
