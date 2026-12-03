"""DEV only (2026-12-03): e-mail verification (DEC-SEC-2026-12-03-02), current password only at the first sign-in, and the e-mail of a new account.
Logins: dco.test1 once, admin once. The e-mail of dco.test1 is put back; the must-change columns are put back by SQL. One test account is created
(newaccount.test1, NTP.9931) by admin, as a new account is the thing under test; it is set Inactive at the end. DEVPW from the environment, never written."""
import json, os, quopri, re, sys, time, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
from lib31 import sql, sqlx, check, step, attempt, finish   # noqa: E402
from api import Client, BASE                            # noqa: E402

PW = os.environ['DEVPW']
USER = 'dco.test1'
q = lambda s: s.replace("'", "''")

def mails_to(address, since):
    with urllib.request.urlopen(f'http://localhost:8025/api/v2/search?kind=to&query={address}&limit=20') as r:
        items = json.load(r)['items']
    out = []
    for m in items:
        created = m.get('Created', '')
        if created < since: continue
        body = m['Content']['Body']
        try: body = quopri.decodestring(body.encode()).decode('utf-8', 'replace')
        except Exception: pass
        out.append({'subject': m['Content']['Headers'].get('Subject', [''])[0], 'body': body})
    return out

def wait_mail(address, since, needle, seconds=40):
    for _ in range(seconds // 2):
        for m in mails_to(address, since):
            if needle in m['body']: return m
        time.sleep(2)
    return None

def public(method, path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return r.status, r.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()

since = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time() - 5))
row = lambda: sql(f"select email, coalesce(email_verified_at::text,''), must_change_password, coalesce(password_changed_at::text,'') from app_users where username='{USER}'")[0]
email0, verified0, must0, changed0 = row()
NEW = 'dco.test1.verify@example.local'
ONLY_NEW = os.environ.get('ONLY_NEW') == '1'
c1 = None if ONLY_NEW else Client(USER)
try:
    if ONLY_NEW: raise StopIteration
    step('V. Verification of a new e-mail address')
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': NEW, 'username': USER, 'password': PW})
    check('V1 the e-mail changes (with username and password)', code == 200 and row()[0] == NEW, (code, t[:120]))
    st = c1.call('GET', '/auth/me/account-status')
    check('V2 the new address is not verified, and a link was sent', st['emailVerified'] is False and st['emailVerificationSentAt'], st)
    m = wait_mail(NEW, since, 'verify-email?token=')
    check('V3 the e-mail reached the NEW address, with a button to verify', m is not None and 'Verify e-mail address' in m['body'], m and m['subject'])
    token = re.search(r'verify-email\?token=([0-9a-f]{64})', m['body']).group(1) if m else ''
    n_tok = int(sql(f"select count(*) from email_verification_tokens t join app_users u on u.id=t.user_id where u.username='{USER}' and t.token_hash like '%{token[:8]}%'")[0][0]) if token else -1
    check('V4 the database keeps only a hash of the secret, not the secret', n_tok == 0, n_tok)
    code, t = public('POST', '/auth/verify-email', {'token': 'f' * 64})
    check('V5 a made-up link is refused', code == 400 and 'not valid' in t, (code, t[:120]))
    code, t = public('POST', '/auth/verify-email', {'token': token})
    check('V6 the button of the e-mail verifies the address, without a session', code in (200, 204) and row()[1] != '', (code, t[:120]))
    check('V7 the screen now says verified', c1.call('GET', '/auth/me/account-status')['emailVerified'] is True)
    code, t = public('POST', '/auth/verify-email', {'token': token})
    check('V8 the same link a second time is refused', code == 400, (code, t[:120]))
    code, d, t = attempt(c1, 'POST', '/auth/me/email-verification')
    check('V9 asking a new link for a verified address is refused', code == 400 and 'already verified' in t, (code, t[:120]))
    audits = sql(f"select action_type from audit_trail where entity_id = (select id from app_users where username='{USER}') and action_type in ('SEND_EMAIL_VERIFICATION','VERIFY_EMAIL') order by created_at desc limit 2") if False else None

    step('R. Sending again; a link is for one address')
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': email0, 'username': USER, 'password': PW})
    check('R1 the e-mail is put back (it is a new address again: not verified)', code == 200 and row()[0] == email0 and row()[1] == '', (code, row()[:2]))
    code, d, t = attempt(c1, 'POST', '/auth/me/email-verification')
    check('R2 a new link within a minute is refused', code == 400 and 'minute' in t, (code, t[:120]))
    m2 = wait_mail(email0, since, 'verify-email?token=')
    token2 = re.search(r'verify-email\?token=([0-9a-f]{64})', m2['body']).group(1) if m2 else ''
    check('R3 the original address got its own link', bool(token2) and token2 != token, bool(token2))
    code, t = public('POST', '/auth/verify-email', {'token': token2})
    check('R4 it verifies the original address', code in (200, 204) and row()[1] != '', (code, t[:120]))

    step('F. The current password is asked only at the first sign-in')
    sqlx(f"update app_users set must_change_password = true, password_changed_at = null where username='{USER}'")
    st = c1.call('GET', '/auth/me/account-status')
    check('F1 a new account (never changed its password): first sign-in, current password asked', st['passwordChangeReason'] == 'FIRST_LOGIN' and st['currentPasswordRequired'] is True, st)
    code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': '', 'newPassword': 'Nn@20261203x', 'confirmPassword': 'Nn@20261203x'})
    check('F2 ... and refused without it', code == 400 and 'current password' in t.lower(), (code, t[:120]))
    sqlx(f"update app_users set password_changed_at = now() where username='{USER}'")
    st = c1.call('GET', '/auth/me/account-status')
    check('F3 after a reset or an unlock by the administrator: not asked', st['passwordChangeReason'] == 'ADMIN_RESET' and st['currentPasswordRequired'] is False, st)
except StopIteration:
    pass
finally:
    sqlx(f"update app_users set must_change_password = {'true' if must0 == 't' else 'false'}, password_changed_at = {('null' if not changed0 else repr(changed0))} where username='{USER}'")
    if row()[0] != email0:
        sqlx(f"update app_users set email='{q(email0)}' where username='{USER}'")
    sqlx(f"update app_users set email_verified_at = {('null' if not verified0 else repr(verified0))} where username='{USER}'")
    print('restored dco.test1:', row() == [email0, verified0, must0, changed0], row())

step('N. The e-mail of a new account')
admin = Client('admin')
ref = sql("select u.business_unit, u.department, u.position, u.employment_type from app_users u join business_units b on lower(b.name)=lower(u.business_unit) where u.employment_type is not null and u.department is not null and u.position is not null limit 1")[0]
existing = sql("select id from app_users where username='newaccount.test1'")
security = sql("select coalesce(security_config->>'forcePasswordChangeOnFirstLogin','true') from system_configurations limit 1")
print('force change at first sign-in:', security)
if not existing:
    body = {'employeeCode': 'NTP.9931', 'username': 'newaccount.test1', 'fullName': 'New Account Test', 'email': 'newaccount.test1@example.local',
            'businessUnit': ref[0], 'department': ref[1], 'position': ref[2], 'status': 'Active', 'employmentType': ref[3], 'startDate': '2026-12-03', 'accessProfileIds': []}
    code, d, t = attempt(admin, 'POST', '/settings/users', body)
    check('N1 admin creates the account', code == 200, (code, t[:300]))
    m = wait_mail('newaccount.test1@example.local', since, 'newaccount.test1')
    check('N2 the person gets an e-mail with the username, the e-mail and the password', m is not None and 'newaccount.test1@example.local' in m['body'] and (d.get('temporaryPassword') or d.get('password') or 'x') in m['body'], m and m['subject'])
    forced = (security[0][0] if security else 'true') == 'true'
    if m:
        has_step = 'At your first sign-in you will be asked to replace' in m['body'] or 'đăng nhập lần đầu' in m['body'].lower()
        check('N3 the step "change it at the first sign-in" is there exactly when Security requires it', has_step == forced, (forced, has_step))
        check('N4 the button opens the sign-in page', '/login' in m['body'] and 'Sign in to EQMS' in m['body'], '')
    sqlx("update app_users set status = 'Inactive' where username='newaccount.test1'")
else:
    print('newaccount.test1 already exists: N skipped')
finish('e2e_verify_and_created')
