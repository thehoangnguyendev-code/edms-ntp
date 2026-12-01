"""DEV only (2026-12-01): the Distribution List of a revision is read only once its training has begun, even in Pending Training and even for a person who holds documents.distribution.manage;
before it begins, a Pending Training revision still takes a department (add only). Reads, and one write that must be refused; nothing is changed. DEVPW from the environment, never written.
Run:  DEVPW=... python e2e_list_locked_when_training_begun.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check, step, attempt   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin')
BEGUN = '7fb8ccfe-fe97-4cef-b64e-4c6f9a3b424a'      # SOP.10340, Pending Training, activity In Progress
NOT_BEGUN = 'ec16d836-8b1d-4d37-a7f3-cb6273017e0a'  # SOP.10384, Pending Training, no activity begun
step('training begun: read only')
d = admin.call('GET', f'/revisions/{BEGUN}/distribution')
check('mode NONE and canAdd false although the revision is in Pending Training', d.get('mode') == 'NONE' and not d.get('canAdd'), (d.get('mode'), d.get('canAdd')))
code, _, text = attempt(admin, 'PUT', f'/revisions/{BEGUN}/distribution', {'departmentIds': [], 'reason': 'RUN30B must be refused'})
check('the PUT is refused (a changed request cannot bring the change back)', code in (400, 403, 409), (code, text[:140]))
step('training not begun: a department can still be added')
n = admin.call('GET', f'/revisions/{NOT_BEGUN}/distribution')
check('Pending Training, not begun: mode ADD_ONLY and canAdd true', n.get('mode') == 'ADD_ONLY' and bool(n.get('canAdd')), (n.get('mode'), n.get('canAdd')))
