"""CLONE only (2026-12-05, DEC-TRAINING-2026-12-05-01 6A and 3A): the factory-wide list is a template copied into the department matrix; the head may change it;
the approver sees what is missing; the list stops applying on top of a department once its effective version carries the rows.
Runs against an isolated backend (:5100) on a throw-away clone of DEV (eqms_tr1205_clone) whose factory list was made EFFECTIVE with 3 test topics by SQL. DEV is not touched.
The throw-away password of the clone comes from CLONEPW (never written)."""
import json, os, subprocess, sys, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
API = 'http://localhost:5100/api'; PW = os.environ['CLONEPW']; DB = 'eqms_tr1205_clone'
QC_MATRIX = 'b3bf2f44-555b-4ae7-b211-0fad3a152534'; QC_EFFECTIVE = 'd2a6ada8-f6c7-449c-92e9-ace6cfcafd67'
NEW_DEPT = 'e94da07e-6160-4f6b-968d-56c4655c15c1'   # Human Resources & Administrator, no matrix yet
T_SAFETY, T_FOOD, T_GMP = 'An toàn lao động (clone test)', 'Vệ sinh an toàn thực phẩm (clone test)', 'Tổng quan GMP (clone test)'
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
    return subprocess.run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'eqms', '-d', DB, '-tAc', q], capture_output=True, text=True, encoding='utf-8', cwd='d:/edms-project').stdout.strip()


def as_request(r):
    return {'group': r.get('rowGroup'), 'topicText': r.get('topicText'), 'documentId': r.get('documentId'), 'annualRequired': r.get('annualRequired'), 'note': r.get('note'),
            'positionIds': r.get('positionIds') or [], 'allEmployees': r.get('allEmployees'), 'gmp': r.get('gmp'), 'trainingUnit': r.get('trainingUnit')}


qc_dept = sql(f"select department_id from training_matrices where id='{QC_MATRIX}'")
req_qc = lambda: sql(f"select count(*) from training_effective_requirements where department_id='{qc_dept}' and factory and topic_text like '%(clone test)'")
check('F0 before: the effective QC version does not carry the list, so the 3 topics of the list apply on top of QC (as before the change)', req_qc() == '3', req_qc())

head = login('uat31.head.qc')
st, v = call('GET', f'/training/matrix-versions/{QC_EFFECTIVE}', head)
check('F1 the effective QC version shows the list "that also applies" on top (legacy version)', st == 200 and len(v.get('factoryRows') or []) == 3 and not v.get('carriesFactoryRows'), (st, len(v.get('factoryRows') or []) if isinstance(v, dict) else v))

st, d = call('POST', f'/training/matrices/{QC_MATRIX}/upgrade', head)
draft = d.get('id') if isinstance(d, dict) else None
rows = {r.get('topicText'): r for r in (d.get('rows') or [])} if isinstance(d, dict) else {}
check('F2 the head upgrades: the new draft carries the list (carriesFactoryRows) and shows nothing on top', st == 200 and d.get('carriesFactoryRows') is True and not d.get('factoryRows'), (st, d if not isinstance(d, dict) else d.get('carriesFactoryRows')))
check('F3 the 3 topics are copied as ordinary plant-wide rows for all employees, with the unit of the list', all(t in rows for t in (T_SAFETY, T_FOOD, T_GMP))
      and all(rows[t]['rowGroup'] == 'FACTORY_GENERAL' and rows[t]['allEmployees'] for t in (T_SAFETY, T_FOOD, T_GMP))
      and rows[T_FOOD].get('trainingUnit') == 'HR' and rows[T_GMP].get('trainingUnit') == 'QA', {t: rows.get(t) for t in (T_FOOD, T_GMP)})
check('F4 the rows of the effective version are kept too (copied, then the list added)', len(d.get('rows') or []) >= 3 + int(sql(f"select count(*) from training_matrix_rows where version_id='{QC_EFFECTIVE}'") or 0) - 0, len(d.get('rows') or []))

# the head changes the copied rows: takes food hygiene out, sets the related department on the safety row (3A: any unit on any group)
new_rows = [as_request(r) for r in d['rows'] if r.get('topicText') != T_FOOD]
for r in new_rows:
    if r['topicText'] == T_SAFETY: r['trainingUnit'] = 'RELATED'
st, s = call('PUT', f'/training/matrix-versions/{draft}', head, {'version': d['version'], 'changeReason': 'clone test 2026-12-05', 'rows': new_rows})
check('F5 the head may take a copied topic out and choose any unit on a plant-wide row (200)', st == 200, (st, s))
st, v2 = call('GET', f'/training/matrix-versions/{draft}', head)
r2 = {r.get('topicText'): r for r in v2['rows']}
check('F6 saved: food hygiene is out, the safety row has "related department", the flag stays', T_FOOD not in r2 and r2[T_SAFETY].get('trainingUnit') == 'RELATED' and v2.get('carriesFactoryRows') is True, (list(r2)[:5], r2.get(T_SAFETY)))
check('F7 the head, who prepares the version, is not shown the comparison with the list (only the reviewer or approver)', v2.get('factoryMissing') == [], v2.get('factoryMissing'))

# the version waits for approval by admin (set on the clone only, the signing flow is tested elsewhere)
admin_id = sql("select id from app_users where username='admin'")
sql(f"update training_matrix_versions set status='PENDING_APPROVAL' where id='{draft}'")
sql(f"insert into training_approval_assignments(id, object_type, object_id, step_code, assignee_user_id) values (gen_random_uuid(), 'TRAINING_MATRIX_VERSION', '{draft}', 'MATRIX_APPROVE', '{admin_id}')")
admin = login('admin')
st, v3 = call('GET', f'/training/matrix-versions/{draft}', admin)
check('F8 the approver sees exactly what the version lacks against the list: the food hygiene topic', st == 200 and v3.get('capabilities', {}).get('approve') and v3.get('factoryMissing') == [T_FOOD], (st, v3.get('factoryMissing') if isinstance(v3, dict) else v3, v3.get('capabilities', {}).get('approve') if isinstance(v3, dict) else None))

# once that version is effective, the list no longer applies on top of QC: QC requires what its own matrix says
sql(f"update training_matrix_versions set status='OBSOLETED' where id='{QC_EFFECTIVE}'")
sql(f"update training_matrix_versions set status='EFFECTIVE', effective_at=now() where id='{draft}'")
own = sql(f"select string_agg(topic_text, '|' order by topic_text) from training_effective_requirements where department_id='{qc_dept}' and topic_text like '%(clone test)'")
fac = sql(f"select count(*) from training_effective_requirements where department_id='{qc_dept}' and factory")
check('F9 effective: QC requires the 2 topics it kept, as its own rows; the taken-out topic and the list on top are gone', own == f'{T_SAFETY}|{T_GMP}' and fac == '0', (own, fac))
other = sql("select count(distinct department_id) from training_effective_requirements where factory and topic_text like '%(clone test)'")
check('F10 the other departments, whose effective versions do not carry the list yet, still get it on top', other.isdigit() and int(other) > 1, other)

# a new department matrix gets the list from its first version
st, n = call('POST', '/training/matrices', admin, {'departmentId': NEW_DEPT})
nrows = {r.get('topicText') for r in (n.get('rows') or [])} if isinstance(n, dict) else set()
check('F11 a new department matrix starts with the 3 topics of the list as its own rows', st == 200 and {T_SAFETY, T_FOOD, T_GMP} <= nrows and n.get('carriesFactoryRows') is True, (st, nrows))
print(f'\n{sum(results)} of {len(results)} checks passed')
