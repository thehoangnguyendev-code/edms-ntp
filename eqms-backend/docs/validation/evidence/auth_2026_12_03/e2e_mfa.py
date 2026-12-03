"""DEV only (2026-12-03): the multi-factor authentication of features/auth end to end with dco.test1 (API, database, Mailhog).
The MFA state of dco.test1 is saved first and put back at the end (factors removed, flags restored). DEVPW from the environment, never written."""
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
flags0 = sql(f"select mfa_enabled, mfa_email_fallback_enabled, mfa_remember_device_enabled from app_users where username='{USER}'")[0]
factors0 = int(sql(f"select count(*) from mfa_factors f join app_users u on u.id=f.user_id where u.username='{USER}'")[0][0])
print('saved', flags0, 'factors', factors0)
assert factors0 == 0, 'expected no factor before the run'
# no trusted device may short-cut the challenge during the run
sqlx(f"update app_users set mfa_remember_device_enabled = false where username='{USER}'")
try:
    s = S(); code, d = s.login()
    check('L0 dco.test1 signs in without MFA (none set up)', code == 200 and s.token, (code, list(d)[:5]))

    step('E. Set up MFA by e-mail (MFA setup screen, "Email Authentication")')
    since = now(); code, d = s.call('POST', '/auth/mfa/setup', {'method': 'email'})
    mailed = mail_code(since)
    check('E1 the code is e-mailed', code == 200 and mailed, (code, mailed))
    check('E2 the code is NOT sent back to the browser (it would make the e-mail step pointless)', d.get('secret') != mailed, {'secret in response': d.get('secret'), 'mailed': mailed})
    code, d = s.call('POST', '/auth/mfa/enable', {'otp': '000000' if mailed != '000000' else '111111', 'method': 'email'})
    check('E3 a wrong code is refused without ending the session (400, not 401)', code == 400, (code, d))
    code, _ = s.call('GET', '/auth/me')
    check('E4 the session still works after the wrong code', code == 200, code)
    code, d = s.call('POST', '/auth/mfa/enable', {'otp': mailed, 'method': 'email'})
    check('E5 the right code enables it', code == 200, (code, d))
    s2 = S(); code, d = s2.login()
    check('E6 the next sign-in asks for a code (e-mail MFA really protects the account)', code in (200, 202) and not d.get('accessToken') and d.get('mfaRequired') is True and 'email' in (d.get('availableMethods') or []), (code, {k: d.get(k) for k in ('mfaRequired', 'availableMethods', 'accessToken')}))
    if d.get('mfaRequired'):
        since = now(); s2.call('POST', '/auth/mfa/send-email-otp', {'mfaToken': d['mfaToken']})
        c = mail_code(since)
        code, v = s2.call('POST', '/auth/mfa/verify', {'mfaToken': d['mfaToken'], 'otp': c, 'method': 'email'})
        check('E7 the e-mailed sign-in code signs in', code == 200 and v.get('accessToken'), code)

    step('A. Set up an authenticator app')
    code, d = s.call('POST', '/auth/mfa/setup', {'method': 'app'})
    secret = d.get('secret')
    check('A1 a secret and an otpauth address are given for the QR code', code == 200 and secret and str(d.get('qrCodeUrl', '')).startswith('otpauth://totp/'), (code, str(d.get('qrCodeUrl'))[:60]))
    code, d = s.call('POST', '/auth/mfa/enable', {'otp': '123456' if totp(secret) != '123456' else '654321', 'method': 'app'})
    check('A2 a wrong app code is refused without ending the session (400, not 401)', code == 400, (code, d))
    code, d = s.call('POST', '/auth/mfa/enable', {'otp': totp(secret), 'method': 'app'})
    check('A3 the code of the app enables it', code == 200, (code, d))
    s3 = S(); code, d = s3.login()
    check('A4 the next sign-in asks for a code, the app is offered', d.get('mfaRequired') is True and 'app' in (d.get('availableMethods') or []), {k: d.get(k) for k in ('mfaRequired', 'availableMethods')})
    if d.get('mfaRequired'):
        code, v = s3.call('POST', '/auth/mfa/verify', {'mfaToken': d['mfaToken'], 'otp': '000000', 'method': 'app'})
        check('A5 a wrong code at sign-in is refused', code == 401, code)
        code, v = s3.call('POST', '/auth/mfa/verify', {'mfaToken': d['mfaToken'], 'otp': totp(secret), 'method': 'app'})
        check('A6 the app code signs in', code == 200 and v.get('accessToken'), (code, v if code != 200 else ''))
    tokens_used = sql(f"select count(*) from audit_logs where action in ('mfa_enabled')")
    code, me = s.call('GET', '/auth/me')
    print('state after app:', {k: me.get(k) for k in ('mfaEnabled', 'mfaEmailFallbackEnabled')})

    step('D. Turn MFA off (Preferences)')
    code, d = s.call('POST', '/auth/mfa/disable', {'password': 'Wrong@123456'})
    check('D1 a wrong password is refused without ending the session (400, not 401)', code == 400, (code, d))
    code, _ = s.call('GET', '/auth/me')
    check('D2 the session still works after the wrong password', code == 200, code)
    code, d = s.call('POST', '/auth/mfa/disable', {'password': PW})
    check('D3 the right password turns it off', code == 200, (code, d))
    fac = sql(f"select method||':'||enabled from mfa_factors f join app_users u on u.id=f.user_id where u.username='{USER}' order by method")
    s4 = S(); code, d = s4.login()
    check('D4 turning the app off leaves only the e-mail code (switched on its own in Preferences); the app is no longer offered', d.get('mfaRequired') is True and d.get('availableMethods') == ['email'], {'factors': fac, 'mfaRequired': d.get('mfaRequired'), 'methods': d.get('availableMethods')})

    step('F. Forgot password (link only; the password is not changed)')
    anon = S(); since = now()
    code, d = anon.call('POST', '/auth/forgot-password', {'identifier': USER, 'reason': 'e2e check'})
    check('F1 asking for a reset link answers the same as for an unknown name', code in (200, 204), code)
    code2, d2 = anon.call('POST', '/auth/forgot-password', {'identifier': 'nobody.unknown.e2e', 'reason': 'e2e check'})
    check('F2 an unknown name gets the same answer (no account discovery)', code2 == code, (code, code2))
    link = None
    for _ in range(20):
        items = json.load(urllib.request.urlopen('http://localhost:8025/api/v2/search?kind=to&query=dco.test1@example.local&limit=5'))['items']
        for m in items:
            if m.get('Created', '') < since: continue
            body = quopri.decodestring(m['Content']['Body'].encode()).decode('utf-8', 'replace')
            f = re.search(r'reset-password\?token=([A-Za-z0-9]+)', body)
            if f: link = f.group(1); break
        if link: break
        time.sleep(2)
    check('F3 the reset link is e-mailed', bool(link), link and link[:8])
    if link:
        code, v = anon.call('GET', '/auth/reset-password/validate-token?token=' + link)
        check('F4 the link is valid', code == 200 and v.get('valid') is True, (code, v))
    code, v = anon.call('GET', '/auth/reset-password/validate-token?token=' + 'x' * 64)
    check('F5 a made-up link is not valid', code == 200 and v.get('valid') is False, (code, v))
    code, v = anon.call('POST', '/auth/login', {'username': USER, 'password': 'Wrong@123456'})
    check('F6 a wrong password is refused with a clear message', code == 401, (code, v))
finally:
    sqlx(f"delete from mfa_trusted_devices where user_id=(select id from app_users where username='{USER}')") if sql("select to_regclass('mfa_trusted_devices') is not null")[0][0] == 't' else None
    sqlx(f"delete from mfa_factors where user_id=(select id from app_users where username='{USER}')")
    sqlx(f"update app_users set mfa_enabled={flags0[0]=='t'}, mfa_email_fallback_enabled={flags0[1]=='t'}, mfa_remember_device_enabled={flags0[2]=='t'} where username='{USER}'")
    print('put back:', sql(f"select mfa_enabled, mfa_email_fallback_enabled, mfa_remember_device_enabled from app_users where username='{USER}'")[0] == flags0)
finish('e2e_mfa')
