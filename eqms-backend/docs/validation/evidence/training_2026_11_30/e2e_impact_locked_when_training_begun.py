"""DEV only (2026-12-01): once the training of a revision has begun (SOP.10340: Pending Training, activity In Progress) the impact assessment and the list of the people to be trained cannot be changed:
assess, add a person, take one off, send the list, and the people that can be offered are all refused by the server. Reads, and writes that must be refused; nothing is changed.
DEVPW from the environment, never written.   Run:  DEVPW=... python e2e_impact_locked_when_training_begun.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check, step, attempt, sign   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin')
LINE = 'b9f83d7f-7de0-40f5-a63e-ae6208d3b250'      # Quality Assurance line of SOP.10340
step('what the screen is told')
l = admin.call('GET', f'/training/impact-lines/{LINE}/required-people')
check('canEdit and canSubmit are false', not l.get('canEdit') and not l.get('canSubmit'), (l.get('canEdit'), l.get('canSubmit')))
step('what the server refuses')
for label, method, path, body in (
    ('assess', 'POST', f'/training/impact-lines/{LINE}/assessment', {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN30B must be refused', 'positionIds': [], 'signatureToken': sign(admin)}),
    ('add a person', 'POST', f'/training/impact-lines/{LINE}/required-people', {'personIds': [admin.user['id']], 'reason': 'RUN30B must be refused'}),
    ('take a person off', 'DELETE', f'/training/impact-lines/{LINE}/required-people/{admin.user["id"]}?reason=RUN30B', None),
    ('send the list', 'POST', f'/training/impact-lines/{LINE}/required-people/submit', {'signatureToken': sign(admin)}),
    ('offer people to add', 'GET', f'/training/impact-lines/{LINE}/eligible-people', None),
):
    code, _, text = attempt(admin, method, path, body)
    check(f'{label} is refused (409 TRAINING_IMPACT_AFTER_NOTICE)', code == 409 and 'AFTER_NOTICE' in text, (code, text[:140]))
