"""DEV only (2026-11-30): SOP.0001 5.3.5 - an Uncontrolled Copy is valid 7 days from the date it is taken. Sets the Uncontrolled Copies Policy to basis DISTRIBUTION, 168 hours, signed by the
administrator. The policy stays configurable on its screen (Eligibility & Validity). Password from DEVPW (never written)."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check, step, sign, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_policy.json')
admin = U('admin')
P = '/documents/administration/uncontrolled-copies-policy'
step('Uncontrolled Copies Policy')
before = admin.call('GET', P)
print('before:', before['validityBasis'], before['validityHours'])
code, d, text = attempt(admin, 'PUT', P, {'validityBasis': 'DISTRIBUTION', 'validityHours': 168, 'signatureToken': sign(admin), 'reason': 'SOP.0001 5.3.5: valid 7 days from the date taken'})
check('1 the policy is saved (DISTRIBUTION, 168 hours)', code == 200, (code, text[:300]))
after = admin.call('GET', P)
check('2 it reads back as 7 days from distribution', after['validityBasis'] == 'DISTRIBUTION' and after['validityHours'] == 168, after)
finish('policy')
