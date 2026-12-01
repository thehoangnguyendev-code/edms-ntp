"""DEV only (2026-12-01): only Document Control (documents.workspace.manage) can change the Distribution List. Reads and one denied write; nothing is changed.
For documents of the DEV list: canAdd as admin (holds the permission), as dco.test1 and as author.test1 (does not), and the denied PUT of a person who is not Document Control.
DEVPW from the environment, never written. Run:  DEVPW=... python e2e_dco_only_distribution.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")

admin, dco, author = U('admin'), U('dco.test1'), U('author.test1')
holds = lambda user: sql(f"select count(*) from app_users u join access_profile_assignments a on a.user_id = u.id where u.username = '{user}'")[0][0]
step('who holds documents.workspace.manage (permission check through the API of each person)')
doc = sql("select id, document_number from documents where document_number = 'SOP.10600'")[0]
did = doc[0]
for name in ('admin', 'dco.test1', 'author.test1', 'user.a.test', 'approver.test1', 'reviewer.test1'):
    c = admin if name == 'admin' else dco if name == 'dco.test1' else (author if name == 'author.test1' else U(name))
    code, d, text = attempt(c, 'GET', f'/documents/{did}/distribution')
    print(name, code, ('mode=%s canAdd=%s' % (d.get('mode'), d.get('canAdd'))) if code == 200 else text[:80])
    if code == 200 and not d.get('canAdd'):
        pc, _, pt = attempt(c, 'PUT', f'/documents/{did}/distribution', {'departmentIds': []})
        check(f'{name} (not Document Control) is refused the PUT of the list', pc in (401, 403), (pc, pt[:100]))
