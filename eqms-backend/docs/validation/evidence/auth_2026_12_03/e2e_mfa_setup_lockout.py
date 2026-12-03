"""DEV only (2026-12-03): the lock after wrong MFA setup codes (Security > Sessions & Accounts) (DEC-SEC-2026-12-03-05), with dco.test1. DEV has none of the
three settings saved, so the defaults apply (10 minutes, 5 wrong codes, counted toward the lockout of 5 login attempts). The run locks dco.test1 on purpose;
its lock, counters, factors, sessions flags are put back at the end. DEVPW from the environment, never written."""
import base64, hashlib, hmac, json, os, quopri, re, struct, sys, time, urllib.request, urllib.error, http.cookiejar
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import sql, sqlx, check, step, finish   # noqa: E402
PW = os.environ['DEVPW']; USER = 'dco.test1'; BASE = 'http://localhost:5000/api'

class S:
    """A browser-like client: cookies, bearer token after sign-in."""
    def __init__(self):
        self.jar = http.cookiejar.CookieJar(); self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar)); self.token = None
    def call(self, method, path, body=None):
        req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
        if self.token: req.add_header('Authorization', 'Bearer ' + self.token)
        try:
            with self.op.open(req) as r: raw = r.read(); code = r.status
        except urllib.error.HTTPError as e: raw = e.read(); code = e.code
        try: data = json.loads(raw) if raw else {}
        except Exception: data = {'raw': raw[:200]}
        return code, data
    def login(self):
        code, d = self.call('POST', '/auth/login', {'username': USER, 'password': PW})
        if code == 200 and d.get('accessToken'): self.token = d['accessToken']
        return code, d

def totp(secret, offset=0):
    key = base64.b32decode(secret.upper() + '=' * (-len(secret) % 8))
    msg = struct.pack('>Q', int(time.time() // 30) + offset)
    h = hmac.new(key, msg, hashlib.sha1).digest(); o = h[-1] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 1000000)

def mail_code(since):
    for _ in range(20):
        items = json.load(urllib.request.urlopen('http://localhost:8025/api/v2/search?kind=to&query=dco.test1@example.local&limit=5'))['items']
        for m in items:
            if m.get('Created', '') < since: continue
            body = quopri.decodestring(m['Content']['Body'].encode()).decode('utf-8', 'replace')
            f = re.search(r'<strong>(\d{6})</strong>', body) or re.search(r'\b(\d{6})\b', re.sub('<[^>]+>', ' ', body))
            if f: return f.group(1)
        time.sleep(2)
    return None

now = lambda: time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time() - 3))

flags0 = sql(f"select mfa_enabled, mfa_email_fallback_enabled, mfa_remember_device_enabled, failed_login_count from app_users where username='{USER}'")[0]
try:
    s = S(); code, d = s.login(); assert s.token, (code, d)
    step('K. Five wrong setup codes in a row (the default lockout of 5 login attempts)')
    since = now(); s.call('POST', '/auth/mfa/setup', {'method': 'email'}); good = mail_code(since)
    bad = '000000' if good != '000000' else '111111'
    messages = []
    for i in range(5):
        code, d = s.call('POST', '/auth/mfa/enable', {'otp': bad, 'method': 'email'})
        messages.append((code, (d.get('error') or {}).get('message', '')))
    print('answers:', messages)
    locked = sql(f"select locked_until is not null and locked_until > now() from app_users where username='{USER}'")[0][0]
    check('K1 the fifth wrong code locks the account and says so', locked == 't' and messages[-1][1].startswith('Account is locked'), (locked, messages[-1]))
    check('K2 the answers before it count down (4, 3, 2, 1 left)', [m[1].split('You have ')[-1][:1] for m in messages[:4]] == ['4', '3', '2', '1'], [m[1][:70] for m in messages[:4]])
    code, _ = s.call('GET', '/auth/me')
    check('K3 the lock ends the session', code == 401, code)
    s2 = S(); code, d = s2.login()
    check('K4 signing in again is refused while locked', code == 401 and 'locked' in str(d).lower(), (code, d))
finally:
    sqlx(f"delete from mfa_factors where user_id=(select id from app_users where username='{USER}')")
    sqlx(f"update app_users set locked_until=null, failed_login_count={flags0[3]}, mfa_enabled={flags0[0]=='t'}, mfa_email_fallback_enabled={flags0[1]=='t'}, mfa_remember_device_enabled={flags0[2]=='t'} where username='{USER}'")
    print('put back:', sql(f"select mfa_enabled, mfa_email_fallback_enabled, mfa_remember_device_enabled, failed_login_count from app_users where username='{USER}'")[0] == flags0, sql(f"select locked_until is null from app_users where username='{USER}'")[0][0])
finish('e2e_mfa_setup_lockout')
