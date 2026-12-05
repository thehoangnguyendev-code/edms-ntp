"""DEV only (2026-12-05, DEC-TRAINING-2026-12-05-01 2A): GMP training is marked by QA on the training activity, and the trainer check reads that mark.
Trainer uat31.s2.qa.pass teaches session 5a7b4fa8 of TRN/QA/26-2013. Activity X (TRN/QA/26-948) holds a record of that trainer; activity Y holds none.
Every mark set here is taken off again at the end, so DEV is left as it was (only the Audit Trail keeps the steps, as it must).
One API login for admin and one for uat31.head.qa. DEVPW from the environment, never written."""
import json, os, subprocess, sys, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
API = 'http://localhost:5000/api'; PW = os.environ['DEVPW']
TRAINER_ACT = '654fb9a1-d2b5-4f80-89c8-76b551fe0edc'; SESSION = '5a7b4fa8-75c2-4bd8-9959-a4b3ff7c212e'
X = '89f44027-508f-444c-85c6-7836825f14b2'   # TRN/QA/26-948, the trainer has a record ("Data integrity: ALCOA+ ...", the name does not say GMP)
Y = 'b5121454-7ef8-4deb-88d8-a6f3cbd09a30'   # a completed activity without a record of the trainer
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


def sql(q):
    return subprocess.run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'eqms', '-d', 'eqms-database', '-tAc', q],
                          capture_output=True, text=True, cwd='d:/edms-project').stdout.strip()


def gmp_of_trainer(tok):
    st, a = call('GET', f'/training/activities/{TRAINER_ACT}', tok)
    s = next(s for s in a['sessions'] if s['id'] == SESSION)
    return s['trainerQualification'].get('gmpTrained')


admin = login('admin')
check('G0 no activity is marked as GMP training on DEV before the test', sql("select count(*) from training_activities where is_gmp") == '0')
g0 = gmp_of_trainer(admin)
check('G1 while nothing is marked, a record whose topic names GMP still counts (the trainer has 4 such records)', g0 is True, g0)

st, a = call('GET', f'/training/activities/{Y}', admin)
check('G2 the activity says isGmp=false and admin may mark it (capability markGmp)', st == 200 and a.get('isGmp') is False and a['capabilities'].get('markGmp') is True, (st, a.get('isGmp'), a.get('capabilities', {}).get('markGmp')))
st, b = call('PUT', f'/training/activities/{Y}/gmp', admin, {'gmp': True})
check('G3 marking without a reason is refused (400 TRAINING_REASON_REQUIRED)', st == 400 and 'TRAINING_REASON_REQUIRED' in json.dumps(b), (st, b))
st, a = call('PUT', f'/training/activities/{Y}/gmp', admin, {'gmp': True, 'reason': 'Test 2026-12-05: GMP overview of the year'})
check('G4 QA marks a completed activity as GMP training (200, isGmp=true)', st == 200 and a.get('isGmp') is True, (st, a))
g = gmp_of_trainer(admin)
check('G5 once an activity is marked, the name of a topic no longer counts: the trainer (no record of a marked activity) is not trained in GMP', g is False, g)
st, a = call('PUT', f'/training/activities/{X}/gmp', admin, {'gmp': True, 'reason': 'Test 2026-12-05: counted as GMP knowledge'})
g = gmp_of_trainer(admin)
check('G6 marking the activity the trainer has a record of (its name does not say GMP) makes the trainer trained in GMP', st == 200 and g is True, (st, g))
audit = sql(f"select count(*) from audit_logs where entity_id='{X}' and action_type='TRAINING_ACTIVITY_GMP_MARKED'")
check('G7 the mark is in the Audit Trail of the activity with its reason', int(audit or 0) >= 1 and 'counted as GMP knowledge' in sql(f"select comment from audit_logs where entity_id='{X}' and action_type='TRAINING_ACTIVITY_GMP_MARKED'"), audit)
recs = sql(f"select count(*) from training_records where activity_id='{X}'")
check('G8 the records of the activity are not changed (training records stay immutable)', recs.isdigit() and int(recs) > 0, recs)

head = login('uat31.head.qa')
st, a = call('GET', f'/training/activities/{X}', head)
check('G9 a head of department sees the mark but may not change it (markGmp=false)', st == 200 and a.get('isGmp') is True and not a['capabilities'].get('markGmp'), (st, a.get('isGmp') if isinstance(a, dict) else a))
st, b = call('PUT', f'/training/activities/{X}/gmp', head, {'gmp': False, 'reason': 'not allowed'})
check('G10 the head cannot take the mark off (403)', st == 403, (st, b))

# put DEV back as it was
st1, _ = call('PUT', f'/training/activities/{X}/gmp', admin, {'gmp': False, 'reason': 'Test 2026-12-05 finished: mark taken off'})
st2, _ = call('PUT', f'/training/activities/{Y}/gmp', admin, {'gmp': False, 'reason': 'Test 2026-12-05 finished: mark taken off'})
check('G11 both marks taken off again (no activity marked on DEV)', st1 == 200 and st2 == 200 and sql("select count(*) from training_activities where is_gmp") == '0')
g = gmp_of_trainer(admin)
check('G12 the trainer is back to the state before the test', g == g0, g)
print(f'\n{sum(results)} of {len(results)} checks passed')
