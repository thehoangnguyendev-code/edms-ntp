"""DEV only (2026-12-03): a new e-mail needs the own username and password; the current password is asked only on the change required at sign-in.
dco.test1, one login. Every value changed is put back (e-mail through the API, the must-change flag by SQL). DEVPW from the environment, never written."""
import os, sys
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
from lib31 import sql, sqlx, check, step, attempt, finish   # noqa: E402
from api import Client                                  # noqa: E402

PW = os.environ['DEVPW']
USER = 'dco.test1'
q = lambda s: s.replace("'", "''")
row = lambda: sql(f"select email, coalesce(phone,''), password_hash, must_change_password from app_users where username='{USER}'")[0]
audits = lambda: int(sql(f"select count(*) from audit_logs a join app_users u on u.id = a.user_id where u.username='{USER}' and a.action = 'UPDATE_PROFILE'")[0][0])

c1 = Client(USER)
email0, phone0, hash0, must0 = row()
NEW = 'dco.test1.new@example.local'
print('saved', email0, phone0, must0)
try:
    step('E. A new e-mail needs the own username and password')
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': NEW})
    check('E1 without username and password: refused, e-mail unchanged', code == 400 and 'username and password' in t and row()[0] == email0, (code, t[:160]))
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': NEW, 'username': 'approver.test1', 'password': PW})
    check('E2 the username of another person (with that person\'s right password): refused', code == 400 and 'not right' in t and row()[0] == email0, (code, t[:160]))
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': NEW, 'username': USER, 'password': 'Wrong@123456'})
    check('E3 own username, wrong password: refused, 400 (the session stays)', code == 400 and row()[0] == email0, (code, t[:160]))
    n = audits()
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': NEW, 'username': USER.upper(), 'password': PW})
    check('E4 own username (any case) and right password: the e-mail changes', code == 200 and row()[0] == NEW, (code, row()[0], t[:120]))
    check('E5 the change is in the Audit Trail', audits() == n + 1, (n, audits()))
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'email': email0, 'username': USER, 'password': PW})
    check('E6 (cleanup) the e-mail is put back the same way', code == 200 and row()[0] == email0, (code, t[:120]))
    code, d, t = attempt(c1, 'PUT', '/auth/me/profile', {'phone': '0901 234 567', 'email': email0})
    check('E7 a phone change with the same e-mail asks for nothing', code == 200 and row()[1] == '0901 234 567', (code, t[:120]))
    attempt(c1, 'PUT', '/auth/me/profile', {'phone': phone0})

    step('F. The current password is asked only on the change required at sign-in')
    sqlx(f"update app_users set must_change_password = true where username='{USER}'")
    code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': '', 'newPassword': 'Nn@20261203x', 'confirmPassword': 'Nn@20261203x'})
    check('F1 required change without the current password: refused', code == 400 and 'current password' in t.lower() and row()[2] == hash0, (code, t[:160]))
    code, d, t = attempt(c1, 'POST', '/auth/me/change-password', {'currentPassword': 'Wrong@123456', 'newPassword': 'Nn@20261203x', 'confirmPassword': 'Nn@20261203x'})
    check('F2 required change with a wrong current password: refused, 400', code == 400 and 'invalid' in t and row()[2] == hash0, (code, t[:160]))
finally:
    sqlx(f"update app_users set must_change_password = {'true' if must0 in ('t', True) else 'false'} where username='{USER}'")
    if row()[0] != email0:
        sqlx(f"update app_users set email='{q(email0)}' where username='{USER}'")
    if row()[1] != phone0:
        attempt(c1, 'PUT', '/auth/me/profile', {'phone': phone0})
    back = row()
    print('restored:', back[0] == email0, back[1] == phone0, back[2] == hash0, back[3] == must0)
finish('e2e_email_reauth')
