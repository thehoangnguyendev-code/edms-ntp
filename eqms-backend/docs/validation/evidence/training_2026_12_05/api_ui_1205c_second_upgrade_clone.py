"""CLONE only (2026-12-05, DEC-TRAINING-2026-12-05-01 6A, correction found while testing): the factory-wide list is copied ONCE. The effective QC version already carries it
and its head took "food hygiene" out (api_1205b). A second upgrade keeps that decision (the topic is not put back) and the approver sees the topic as missing.
API part as uat31.head.qc, screenshots as admin on the isolated stack (Vite :3112 -> :5100 -> eqms_tr1205_clone). CLONEPW from the environment, never written."""
import json, os, re, subprocess, sys, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
API = 'http://localhost:5100/api'; B = 'http://localhost:3112'; PW = os.environ['CLONEPW']
QC_MATRIX = 'b3bf2f44-555b-4ae7-b211-0fad3a152534'; T_FOOD = 'Vệ sinh an toàn thực phẩm (clone test)'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
def shot(p, n): p.screenshot(path=os.path.join(OUT, n + '.png')); print('shot', n, flush=True)
def sql(q): return subprocess.run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'eqms', '-d', 'eqms_tr1205_clone', '-tAc', q], capture_output=True, text=True, encoding='utf-8', cwd='d:/edms-project').stdout.strip()
def call(method, path, token=None, body=None):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r: raw = r.read(); return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e: return e.code, e.read().decode(errors='replace')[:300]

st, b = call('POST', '/auth/login', body={'username': 'uat31.head.qc', 'password': PW}); head = b['accessToken']
st, d = call('POST', f'/training/matrices/{QC_MATRIX}/upgrade', head)
topics = [r.get('topicText') for r in d.get('rows', [])] if isinstance(d, dict) else []
check('U1 second upgrade: the new draft carries the list', st == 200 and d.get('carriesFactoryRows') is True, (st, d if not isinstance(d, dict) else d.get('carriesFactoryRows')))
check('U2 the topic the head took out is NOT put back; the 2 kept topics are there once each', T_FOOD not in topics and topics.count('An toàn lao động (clone test)') == 1 and topics.count('Tổng quan GMP (clone test)') == 1, [t for t in topics if t and 'clone test' in t])
draft = d['id']

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(9000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{draft}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    table = p.locator('table').first; table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    check('U3 the copied topics are ordinary rows of the plant-wide group in the grid', table.get_by_text(re.compile(r'\(clone test\)')).count() == 2, table.get_by_text(re.compile(r'\(clone test\)')).count())
    check('U4 no "also applies" list on top for this version', p.get_by_text(re.compile(r'cũng áp dụng|also applies', re.I)).count() == 0)
    shot(p, '790-clone-qc-draft-factory-topics-as-own-rows')
    sql(f"update training_matrix_versions set status='PENDING_APPROVAL' where id='{draft}'")
    sql(f"insert into training_approval_assignments(id, object_type, object_id, step_code, assignee_user_id) select gen_random_uuid(), 'TRAINING_MATRIX_VERSION', '{draft}', 'MATRIX_APPROVE', id from app_users where username='admin'")
    p.reload(wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    check('U5 the approver sees the topic missing against the list', p.get_by_text(re.compile(r'Có trong Danh mục chung toàn nhà máy nhưng không có trong phiên bản này \(1\)')).count() > 0 and p.get_by_text(T_FOOD).count() > 0)
    shot(p, '791-clone-approver-sees-missing-factory-topic')
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
