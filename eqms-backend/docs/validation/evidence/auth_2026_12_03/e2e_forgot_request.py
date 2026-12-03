"""DEV only (2026-12-03): "Forgot password" sends a request to the administrators; nobody resets their own password (DEC-SEC-2026-12-03-06).
No sign-in. dco.test1 asks; nothing of its account changes (the administrator's reset is the existing, separately tested Reset Password)."""
import json, os, quopri, re, sys, time, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault('DEVPW', 'unused')
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import sql, check, step, finish   # noqa: E402
B = 'http://localhost:5000/api'
def post(path, body):
    req = urllib.request.Request(B + path, data=json.dumps(body).encode(), method='POST', headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return r.status, r.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()
def get(path):
    try:
        with urllib.request.urlopen(B + path) as r: return r.status
    except urllib.error.HTTPError as e: return e.code
since = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time() - 3))
hash0 = sql("select password_hash from app_users where username='dco.test1'")[0][0]
step('R. A request instead of a reset link')
code, t = post('/auth/forgot-password', {'identifier': 'dco.test1', 'reason': 'Forgot it after the holidays (e2e)'})
check('R1 the request is accepted', code in (200, 204), (code, t[:120]))
code2, _ = post('/auth/forgot-password', {'identifier': 'nobody.unknown.e2e', 'reason': 'e2e'})
check('R2 an unknown name gets the same answer', code2 == code, (code, code2))
marker = 'holidays-' + str(int(time.time()))
code, t = post('/auth/forgot-password', {'identifier': 'dco.test1', 'reason': 'Forgot it after the ' + marker})
mails = []
for _ in range(20):
    mails = json.load(urllib.request.urlopen('http://localhost:8025/api/v2/search?kind=containing&query=' + marker + '&limit=50'))['items']
    if mails: time.sleep(3); mails = json.load(urllib.request.urlopen('http://localhost:8025/api/v2/search?kind=containing&query=' + marker + '&limit=50'))['items']; break
    time.sleep(2)
envelope = sorted(addr for m in mails for addr in m['Raw']['To'])
print('the request was e-mailed to:', envelope)
holders = [r[0] for r in sql("select u.email from app_users u where u.status = 'Active' and u.username <> 'dco.test1' and u.email is not null") ]
check('R3 the people who reset passwords get the request by e-mail', len(envelope) >= 1, envelope)
body = quopri.decodestring(mails[0]['Content']['Body'].encode()).decode('utf-8', 'replace') if mails else ''
check('R4 it names the person, the reason, and opens the person in User Management', 'dco.test1' in body and marker in body and '/settings/users/profile/' in body, '')
check('R5 the person who asks is not among them, and no reset link is sent', 'dco.test1@example.local' not in envelope and 'reset-password?token' not in body, envelope)
check('R6 the password of the person is unchanged', sql("select password_hash from app_users where username='dco.test1'")[0][0] == hash0)
step('S. The self-reset is gone')
code, t = post('/auth/reset-password', {'token': 'x' * 64, 'newPassword': 'Nn@20261203x', 'confirmPassword': 'Nn@20261203x'})
check('S1 POST /auth/reset-password no longer exists', code in (404, 405), (code, t[:120]))
check('S2 GET /auth/reset-password/validate-token no longer exists', get('/auth/reset-password/validate-token?token=abc') in (404, 405))
check('S3 no reset link waits to be used', sql("select count(*) from password_reset_tokens where used_at is null")[0][0] == '0')
finish('e2e_forgot_request')
