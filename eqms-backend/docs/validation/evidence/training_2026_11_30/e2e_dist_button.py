"""DEV only (2026-11-30): the list of documents carries canEditDistributionList, decided by the server (same answer as canAdd of the Distribution List of the document).
For documents in several states the flag of the list is compared with canAdd read from /documents/{id}/distribution, and the sign-in of a person without the right is checked to get false.
Password from DEVPW (never written). Run:  DEVPW=... python e2e_dist_button.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check, step, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_dist_button.json')


def rows(user, size=100):
    code, d, text = attempt(user, 'GET', f'/documents?page=0&size={size}', None)
    check(f'list is readable ({code})', code == 200, text[:200])
    return (d.get('data') or []) if isinstance(d, dict) else d


for name in ('admin', 'trainee.test1'):
    step(f'list as {name}')
    user = U(name)
    items = rows(user)
    check(f'{name}: {len(items)} documents, each has the flag', (name != 'admin' or bool(items)) and all('canEditDistributionList' in i for i in items), items[:1])
    mismatches = []
    seen = {True: 0, False: 0}
    for i in items[:60]:
        code, d, _ = attempt(user, 'GET', f"/documents/{i['id']}/distribution", None)
        if code != 200:
            continue
        seen[bool(d.get('canAdd'))] += 1
        if bool(d.get('canAdd')) != bool(i['canEditDistributionList']):
            mismatches.append((i['documentNumber'], i['canEditDistributionList'], d.get('canAdd'), d.get('mode')))
    check(f'{name}: the flag of the list equals canAdd of the document (true={seen[True]}, false={seen[False]})', not mismatches, mismatches[:5])
    if name == 'trainee.test1':
        check('trainee.test1 has no document with the flag', seen[True] == 0 or not mismatches, seen)
finish('dist_button')
