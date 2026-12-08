"""DEV only, read only: the same trainee account opens other people's records by id. One login. DEVPW from the environment."""
import json, os, subprocess, sys, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
API = 'http://127.0.0.1:5000/api'
def sql(q):
    return subprocess.run(['docker','compose','exec','-T','postgres','psql','-U','eqms','-d','eqms-database','-tAc',q],capture_output=True,text=True,encoding='utf-8').stdout.strip().splitlines()
def call(method, path, tok=None, body=None):
    r = urllib.request.Request(API+path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type':'application/json', **({'Authorization':'Bearer '+tok} if tok else {})})
    try:
        with urllib.request.urlopen(r, timeout=15) as x: return x.status, x.read(3_000_000)
    except urllib.error.HTTPError as e: return e.code, e.read(200)
    except Exception as e: return -1, str(e).encode()
st, raw = call('POST','/auth/login',body={'username':sys.argv[1],'password':os.environ['DEVPW']})
tok = json.loads(raw)['accessToken']
for p in ['/metadata/users/paged','/documents/knowledge-portal/sharing/users','/system/dependencies','/auth/sessions','/documents/knowledge-portal/sharing/managed']:
    st, raw = call('GET', p, tok); b = json.loads(raw)
    items = b if isinstance(b, list) else next((b[k] for k in ('content','items','data') if isinstance(b.get(k), list)), None)
    print(p, st, 'fields:', list(items[0]) if items else b)
    if p == '/system/dependencies': print('   ', json.dumps(b, ensure_ascii=False)[:500])
    if p == '/auth/sessions': print('    distinct user ids:', len({i.get('userId') for i in items}))
def one(table, where='true'):
    r = sql(f"select id from {table} where {where} limit 1"); return r[0] if r else None
cases = [('documents','/documents/{}'),('document_revisions','/revisions/{}'),('controlled_copies','/controlled-copies/{}'),('controlled_copies','/controlled-copies/{}/workflow'),
 ('uncontrolled_copies','/uncontrolled-copies/{}/file'),('uncontrolled_copies','/uncontrolled-copies/{}/preview'),('audit_logs','/audit-trail/{}'),('app_users','/settings/users/{}'),
 ('permission_sets','/security/permission-sets/{}'),('permission_sets','/security/permission-sets/{}/permissions'),('sod_constraints','/security/sod-constraints/{}'),('workflow_roles','/security/workflow-roles/catalog/{}'),
 ('lifecycle_state_policies','/security/lifecycle-state-policies/{}'),('training_activities','/training/activities/{}'),('training_records','/training/records/{}'),('roles','/security/access-profiles/{}')]
for table, path in cases:
    i = one(table, "username='admin'" if table=='app_users' else 'true')
    if not i: print(table, '(no row)'); continue
    st, raw = call('GET', path.format(i), tok)
    print(st, path, raw[:220].decode(errors='replace') if st == 200 else raw[:100].decode(errors='replace'))
