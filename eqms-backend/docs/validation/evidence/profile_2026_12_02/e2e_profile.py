"""DEV only (2026-12-02): the Personal Information screen end to end with dco.test1 (API, server, database). Every value the run changes is put back:
phone, e-mail and full name through the same API, the password by writing back the three password columns saved at the start (the history of the last
passwords would refuse the old password through the API). DEVPW from the environment, never written. Logins: three of dco.test1 (sessions)."""
import json, os, sys, time
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
from lib31 import sql, sqlx, check, step, attempt, finish   # noqa: E402
from api import Client                                  # noqa: E402

PW = os.environ['DEVPW']
ONLY_CHANGE = os.environ.get('ONLY_CHANGE') == '1'
USER = 'dco.test1'
q = lambda s: s.replace("'", "''")
row = lambda: sql(f"select email, coalesce(phone,''), full_name, password_hash, coalesce(password_history::text,''), password_changed_at from app_users where username='{USER}'")[0]
audits = lambda action: int(sql(f"select count(*) from audit_logs a join app_users u on u.id = a.user_id where u.username='{USER}' and a.action = '{action}'")[0][0])

c1 = Client(USER)
saved = row()
email0, phone0, name0, hash0, hist0, changed0 = saved
print('saved', email0, phone0, name0, changed0)

def restore_password():
    if row()[3] == hash0:
        return
    hist_sql = 'null' if not hist0 else "'" + q(hist0) + "'"
    changed_sql = 'null' if not changed0 else "'" + changed0 + "'"
    sqlx(f"update app_users set password_hash='{q(hash0)}', password_history={hist_sql}, password_changed_at={changed_sql} where username='{USER}'")


try:
    if not ONLY_CHANGE:
        step('A. Account: what the screen reads and saves')
        me = c1.call('GET', '/auth/me')
        check('A1 the screen reads the person of the database', me.get('email') == email0 and (me.get('phone') or '') == phone0 and me.get('fullName') == name0, (me.get('email'), me.get('phone'), me.get('fullName')))
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'phone': '0901 234 567'})
        check('A2 a new phone is saved', code == 200 and row()[1] == '0901 234 567', (code, row()[1], t[:150]))
        attempt(c1, 'PUT', '/auth/me/profile', {'phone': phone0})
        other = sql(f"select email from app_users where username <> '{USER}' and email is not null and email <> '' limit 1")[0][0]
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': other})
        check('A3 an e-mail of another account is refused', code == 400 and row()[0] == email0, (code, t[:150]))
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': 'not-an-email'})
        check('A4 an e-mail that is not an e-mail is refused', code in (400, 422) and row()[0] == email0, (code, row()[0], t[:150]))
        if row()[0] != email0: sqlx(f"update app_users set email='{q(email0)}' where username='{USER}'")
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'avatar': 'data:image/png;base64,' + 'A' * 2_000_001})
        check('A5 a picture too large is refused', code in (400, 422), (code, t[:150]))
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'fullName': 'Somebody Else'})
        check('A6 a person cannot rename themselves (the name printed on their signatures)', code >= 400 and row()[2] == name0, (code, row()[2], t[:150]))
        if row()[2] != name0: sqlx(f"update app_users set full_name='{q(name0)}' where username='{USER}'")
        code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'fullName': name0, 'phone': phone0})
        check('A7 sending the same name back is accepted', code == 200, (code, t[:120]))

        step('B. Password')
        pol = c1.call('GET', '/auth/password-policy')
        check('B1 the screen reads the password policy', 'passwordMinLength' in pol or 'minLength' in pol, list(pol)[:8])
        code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': PW, 'newPassword': 'Nn@20261202x', 'confirmPassword': 'Nn@20261202y'})
        check('B2 two different passwords are refused', code == 400 and row()[3] == hash0, (code, t[:150]))
        code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': PW, 'newPassword': 'abcdefgh', 'confirmPassword': 'abcdefgh'})
        check('B3 a password against the policy is refused', code == 400 and row()[3] == hash0, (code, t[:150]))
        code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': PW, 'newPassword': PW, 'confirmPassword': PW})
        check('B4 the password in use is refused (history)', code == 400 and row()[3] == hash0, (code, t[:150]))
        code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': 'Wrong@123456', 'newPassword': 'Nn@20261202x', 'confirmPassword': 'Nn@20261202x'})
        check('B5 a wrong current password is refused with 400 (a 401 would sign the person out)', code == 400 and row()[3] == hash0, (code, t[:150]))
    else:
        step('B. Password: the real change only')
    if row()[3] == hash0:
        n_aud = audits('CHANGE_PASSWORD')
        # Personal Information sends no current password (owner decision DEC-SEC-2026-12-02-02)
        code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': '', 'newPassword': 'Nn@20261202x', 'confirmPassword': 'Nn@20261202x'})
        after = row()
        check('B7 the password is changed without the current password, as the screen sends it', code in (200, 204) and after[3] != hash0 and str(after[5]) != str(changed0), (code, t[:150]))
        check('B8 the history keeps the new password', len(after[4]) > len(hist0), (len(hist0), len(after[4])))
        check('B9 the change is in the Audit Trail', audits('CHANGE_PASSWORD') == n_aud + 1, (n_aud, audits('CHANGE_PASSWORD')))
        if after[3] != hash0:   # only when the password really changed: a wrong signature password counts toward the lock
            code, d, t = attempt(c1, 'POST', '/auth/verify-signature', {'username': USER, 'password': 'Nn@20261202x'})
            check('B10 the new password is the one that works now', code == 200, (code, t[:120]))
        restore_password()
        code, d, t = attempt(c1, 'POST', '/auth/verify-signature', {'username': USER, 'password': PW})
        check('B11 (cleanup) the original password works again', code == 200, (code, t[:120]))

    if not ONLY_CHANGE:
        step('C. Sessions')
        c2 = Client(USER); time.sleep(2)
        lst = c1.call('GET', '/auth/sessions')
        check('C1 the other session is listed, the current one marked', sum(1 for s in lst if s.get('current')) == 1 and len(lst) >= 2, [(s.get('device'), s.get('current')) for s in lst[:4]])
        check('C2 each session says which device it is (not "Unknown Device")', all(s.get('device') and s['device'] != 'Unknown Device' for s in lst[:2]), [s.get('device') for s in lst[:3]])
        sid2 = sql(f"select s.id from auth_sessions s join app_users u on u.id = s.user_id where u.username='{USER}' and s.revoked_at is null order by s.created_at desc limit 1")[0][0]
        code, d, t = attempt(c1, 'DELETE', f'/auth/sessions/{sid2}')
        code2, _, _ = attempt(c2, 'GET', '/auth/me')
        check('C3 a session ended from the screen can no longer be used', code in (200, 204) and code2 == 401, (code, code2))
        foreign = sql(f"select s.id from auth_sessions s join app_users u on u.id = s.user_id where u.username <> '{USER}' and s.revoked_at is null limit 1")
        if foreign:
            code, d, t = attempt(c1, 'DELETE', f'/auth/sessions/{foreign[0][0]}')
            still = sql(f"select revoked_at is null from auth_sessions where id='{foreign[0][0]}'")[0][0]
            check('C4 the session of another person cannot be ended', code in (401, 403, 404) and still == 't', (code, still))
        code, d, t = attempt(c1, 'DELETE', '/auth/sessions/not-a-session')
        check('C5 a wrong session id is a clean 400/404, not a server error', code in (400, 404), (code, t[:120]))
        c3 = Client(USER)
        code, d, t = attempt(c1, 'DELETE', '/auth/sessions')
        code3, _, _ = attempt(c3, 'GET', '/auth/me')
        code1, _, _ = attempt(c1, 'GET', '/auth/me')
        check('C6 "end the other sessions" ends them and keeps this one', code in (200, 204) and code3 == 401 and code1 == 200, (code, code3, code1))
finally:
    # put everything back as it was
    attempt(c1, 'PUT', '/auth/me/profile', {'phone': phone0})
    if row()[2] != name0:
        sqlx(f"update app_users set full_name='{q(name0)}' where username='{USER}'")
    try:
        restore_password()
    except SystemExit:
        # last resort: the shared DEV test password, copied from another test account
        sqlx(f"update app_users d set password_hash = a.password_hash, password_history = null, password_changed_at = null from app_users a where d.username='{USER}' and a.username='approver.test1'")
    if row()[0] != email0:
        sqlx(f"update app_users set email='{q(email0)}' where username='{USER}'")
    back = row()
    print('restored:', back[0] == email0, back[1] == phone0, back[2] == name0, back[3] == hash0, back[4] == hist0)
    code, d, t = attempt(c1, 'POST', '/auth/verify-signature', {'username': USER, 'password': PW})
    print('the original password works again:', code)
finish('e2e_profile_change' if ONLY_CHANGE else 'e2e_profile')
