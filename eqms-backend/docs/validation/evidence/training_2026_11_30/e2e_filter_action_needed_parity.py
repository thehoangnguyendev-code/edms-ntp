"""DEV only (2026-12-01): the filter "Action Needed" of the Document Impact Assessment offers the values of the column of that name, and each value returns exactly the lines whose column shows it.
Reads only. DEVPW from the environment, never written.   Run:  DEVPW=... python e2e_filter_action_needed_parity.py"""
import os, sys, collections
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, check, step   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
admin = U('admin'); dept = '23111111-1111-1111-1111-111111111111'


def all_rows(extra=''):
    out, page = [], 1
    while True:
        r = admin.call('GET', f'/training/document-impact-assessments?limit=100&page={page}&departmentId={dept}{extra}')
        out += r['data']
        if page >= r['pagination']['totalPages']:
            return out
        page += 1


step('every value of the column, as a filter')
rows = all_rows()
by_column = collections.Counter(x.get('nextAction') for x in rows)
print('column values:', dict(by_column))
for value in ('ASSESS', 'UPDATE_MATRIX', 'SEND_LIST', 'AWAITING_ASSESSMENT', 'AWAITING_LIST', 'DEVIATION'):
    got = all_rows(f'&needs={value}')
    check(f'{value}: {len(got)} lines, all show it in the column, and as many as the column has', all(x.get('nextAction') == value for x in got) and len(got) == by_column.get(value, 0), (len(got), by_column.get(value, 0)))
got = all_rows('&needs=ASSESSABLE')
check('ASSESSABLE (kept): every line the department can still act on', all(x.get('nextAction') not in ('DEVIATION', 'NONE') for x in got) and len(got) == sum(by_column.get(k, 0) for k in ('ASSESS', 'UPDATE_MATRIX', 'SEND_LIST', 'AWAITING_ASSESSMENT', 'AWAITING_LIST')), len(got))
