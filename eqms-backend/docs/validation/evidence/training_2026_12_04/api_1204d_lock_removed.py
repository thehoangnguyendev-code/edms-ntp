"""DEV only (2026-12-04, DEC-TRAINING-2026-12-04-04): after the QA row lock was removed.
1. A head of department (uat31.head.qa: training.matrix.manage, own department only, no training.scope.all) edits a row of the own draft matrix into an
   "all employees" row and saves it, sending also the old `locked: true` the way an old client would: the save is accepted, the row is all-employees, and
   no `locked` value comes back. The draft is then saved back exactly as it was (rows and change reason compared before/after).
2. The removed endpoint POST /training/matrix-versions/{id}/apply-locked-rows answers 404 for admin (all permissions), so it is gone, not only refused.
One API login per account. DEVPW from the environment, never written."""
import json, os, sys, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
API = 'http://localhost:5000/api'; PW = os.environ['DEVPW']
DRAFT = 'bb406d2f-d710-4562-a97d-443b5d28feb9'   # Quality Assurance, version 6 (DRAFT)
results = []


def check(name, ok, detail=''):
    results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  [{detail}]'), flush=True)


def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read(); return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw.decode(errors='replace')[:300]


def login(user):
    st, b = call('POST', '/auth/login', body={'username': user, 'password': PW})
    tok = (b or {}).get('accessToken') if isinstance(b, dict) else None
    if not tok: print('login failed', user, st, b); sys.exit(1)
    return tok


def body_of(v, rows):
    return {'version': v['version'], 'changeReason': v.get('changeReason'), 'rows': rows}


def as_request(r):
    return {'group': r.get('rowGroup'), 'topicText': r.get('topicText'), 'documentId': r.get('documentId'), 'annualRequired': r.get('annualRequired'),
            'note': r.get('note'), 'positionIds': r.get('positionIds') or [], 'allEmployees': r.get('allEmployees'), 'gmp': r.get('gmp'),
            'trainingUnit': r.get('trainingUnit')}


def shape(v):
    return [(r.get('rowGroup'), r.get('topicText'), r.get('documentId'), r.get('annualRequired'), r.get('allEmployees'), r.get('gmp'), r.get('trainingUnit'),
             r.get('note'), sorted(r.get('positionIds') or [])) for r in v['rows']], v.get('changeReason')


# ---- 1. head of department of Quality Assurance
head = login('uat31.head.qa')
st, v = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H0 the head of QA opens the own draft matrix', st == 200 and v.get('status') == 'DRAFT', st)
caps = v.get('capabilities', {})
check('H1 the head may edit the draft (no training.scope.all needed for the own department)', caps.get('edit') is True, caps)
check('H2 the version sent to the screen has no "locked" value on any row', all('locked' not in r for r in v['rows']), [list(r) for r in v['rows']][:1])
check('H3 the rows read are all the rows (no unit filter applied)', not v.get('unitFilter'), v.get('unitFilter'))
before = shape(v)
target = next((i for i, r in enumerate(v['rows']) if not r.get('allEmployees')), None)
check('H4 a row that is not yet "all employees" exists to change', target is not None)
rows = [as_request(r) for r in v['rows']]
rows[target] = {**rows[target], 'allEmployees': True, 'locked': True}
st, saved = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v, rows))
check('H5 the head saves the row as "all employees", the old locked:true is ignored (200)', st == 200, (st, saved))
st, v2 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
row2 = v2['rows'][target]
check('H6 the saved row is now an "all employees" row', row2.get('allEmployees') is True, row2)
check('H7 still no "locked" value comes back', 'locked' not in row2, list(row2))
# set back the "all employees" mark of the row the way the head would: take it off again
rows2 = [as_request(r) for r in v2['rows']]
rows2[target] = {**rows2[target], 'allEmployees': False}
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v2, rows2))
check('H8 the head takes the "all employees" mark off again (200)', st == 200, st)
# an all-employees row gets every active position of the department as cells; put back the exact cells it had
st, v3 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
rows3 = [as_request(r) for r in v['rows']]
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v3, rows3))
st, v4 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H9 the draft is back exactly as it was (rows, cells and change reason)', shape(v4) == before, (shape(v4), before))

# ---- 1b. the head sets the training unit of a row (SOP.0003 3, 5.3.1); a GMP mark sent by the head is not taken (it stays with Training administration)
st, v5 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
t = next(i for i, r in enumerate(v5['rows']) if not r.get('gmp') and r.get('rowGroup') == 'FACTORY_GENERAL')
new_unit = 'HR'
rows5 = [as_request(r) for r in v5['rows']]
rows5[t] = {**rows5[t], 'trainingUnit': new_unit, 'gmp': True}
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v5, rows5))
st6, v6 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H10 the head saves a training unit on a row (200) and it is kept', st == 200 and v6['rows'][t].get('trainingUnit') == new_unit, (st, v6['rows'][t]))
check('H11 the GMP mark sent by the head is not taken', not v6['rows'][t].get('gmp'), v6['rows'][t])
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v6, [as_request(r) for r in v['rows']]))
st, v7 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H12 the draft is back exactly as it was after the unit test', shape(v7) == before, (shape(v7), before))

# ---- 1c. DEC-TRAINING-2026-12-05-01 (3A, replaces DEC-TRAINING-2026-12-04-06): the unit follows the content (SOP.0003 5.1.1), not the group: any unit on any row
rows8 = [as_request(r) for r in v7['rows']]
f = next(i for i, r in enumerate(v7['rows']) if r.get('rowGroup') == 'FACTORY_GENERAL')
s_ = next(i for i, r in enumerate(v7['rows']) if r.get('rowGroup') == 'SOP')
rows8[f] = {**rows8[f], 'trainingUnit': 'RELATED'}
st, b = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v7, rows8))
check('H13 "related department" on a plant-wide general topic is accepted now (200)', st == 200, (st, b))
st, v8 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H14 and it is kept', v8['rows'][f].get('trainingUnit') == 'RELATED', v8['rows'][f])
rows9 = [as_request(r) for r in v8['rows']]
rows9[f] = {**rows9[f], 'trainingUnit': 'QA'}
rows9[s_] = {**rows9[s_], 'trainingUnit': 'RELATED'}
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v8, rows9))
st9, v9 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H15 QA on the general topic and "related department" on the SOP row are kept (200)', st == 200 and v9['rows'][f].get('trainingUnit') == 'QA' and v9['rows'][s_].get('trainingUnit') == 'RELATED', (st, v9['rows']))
st, _ = call('PUT', f'/training/matrix-versions/{DRAFT}', head, body_of(v9, [as_request(r) for r in v['rows']]))
st, v10 = call('GET', f'/training/matrix-versions/{DRAFT}', head)
check('H16 the draft is back exactly as it was at the end', shape(v10) == before, (shape(v10), before))

# ---- 2. the removed endpoint, asked by the account that holds every permission
admin = login('admin')
st, b = call('POST', f'/training/matrix-versions/{DRAFT}/apply-locked-rows', admin)
check('E1 POST apply-locked-rows answers 404 for admin (the endpoint is gone)', st == 404, (st, b))
st, b = call('POST', f'/training/matrix-versions/{DRAFT}/apply-locked-rows', head)
check('E2 POST apply-locked-rows answers 404 for the head of QA too', st == 404, (st, b))

print(f'\n{sum(results)} of {len(results)} checks passed')
