"""DEV only, read only (2026-12-05): calls every GET route without a path variable with a trainee account (training.module.view, training.self.view)
and records the status and how many items came back. One login. DEVPW from the environment, never written."""
import threading, re, glob, os, json, sys, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
API = 'http://127.0.0.1:5000/api'
def routes():
    for p in glob.glob('eqms-backend/src/main/java/**/*Controller.java', recursive=True):
        s = open(p, encoding='utf-8').read()
        c = re.search(r'@RequestMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?\{?\s*"([^"]*)"', s)
        base = c.group(1) if c else ''
        for m in re.finditer(r'@GetMapping(\([^\n]*\))?', s):
            q = re.search(r'"([^"]*)"', m.group(1) or '')
            path = ('/' + base.strip('/') + '/' + (q.group(1).strip('/') if q else '')).rstrip('/')
            path = path.replace('//', '/')
            yield path, os.path.basename(p)[:-5]
def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, r.headers.get('Content-Type', ''), r.read(3_000_000)
    except urllib.error.HTTPError as e:
        return e.code, '', e.read(400)
    except Exception as e:
        return 0, '', str(e).encode()
st, _, raw = call('POST', '/auth/login', body={'username': sys.argv[1], 'password': os.environ['DEVPW']})
tok = json.loads(raw).get('accessToken') if st == 200 else None
if not tok: print('login failed', st, raw[:200]); sys.exit(1)
def size(ct, raw):
    if 'json' not in ct: return f'{len(raw)} bytes {ct.split(";")[0]}'
    try: b = json.loads(raw)
    except Exception: return f'{len(raw)} bytes'
    if isinstance(b, list): return f'{len(b)} items'
    for k in ('content', 'items', 'data', 'rows', 'results'):
        if isinstance(b.get(k) if isinstance(b, dict) else None, list):
            return f'{len(b[k])} items of {b.get("totalElements", b.get("total", "?"))}'
    return 'object: ' + ','.join(list(b)[:6]) if isinstance(b, dict) else str(b)[:40]
rows = []
for path, ctl in sorted(set(routes())):
    if '{' in path or re.search(r'stream|events|subscribe', path): continue
    box = []
    t = threading.Thread(target=lambda: box.append(call('GET', path.replace('/api', '', 1) if path.startswith('/api/') else path, tok)), daemon=True); t.start(); t.join(12)
    st, ct, raw = box[0] if box else (-1, '', b'no end within 12 s (a stream)')
    print(st, path, ctl, size(ct, raw) if st == 200 else raw[:90].decode(errors='replace'), sep=' | ', flush=True)
    rows.append((st, path, ctl, size(ct, raw) if st == 200 else raw[:90].decode(errors='replace')))
from collections import Counter
print('called', len(rows), dict(Counter(r[0] for r in rows)))
