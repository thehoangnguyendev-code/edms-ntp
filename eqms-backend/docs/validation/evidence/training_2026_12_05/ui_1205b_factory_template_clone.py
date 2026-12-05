"""CLONE only (2026-12-05, DEC-TRAINING-2026-12-05-01 6A): screenshots on the isolated stack (Vite :3112 -> backend :5100 -> eqms_tr1205_clone).
1) the first draft of a new department matrix starts with the 3 topics of the factory-wide list as its own rows; 2) after one topic is taken out and the version waits for
the approver (set by SQL on the clone), the approver sees what is missing against the list. CLONEPW from the environment, never written. DEV is not touched."""
import os, re, subprocess, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'screens')
PW = os.environ['CLONEPW']; B = 'http://localhost:3112'; DRAFT = '18b01734-8adc-4538-8925-8cef41fbd932'
results = []
def check(n, ok, d=''): results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{d}]'), flush=True)
def shot(p, n): p.screenshot(path=os.path.join(OUT, n + '.png')); print('shot', n, flush=True)
def sql(q): return subprocess.run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'eqms', '-d', 'eqms_tr1205_clone', '-tAc', q], capture_output=True, text=True, encoding='utf-8', cwd='d:/edms-project').stdout.strip()
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True); ctx = br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(9000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)
    p.goto(B + f'/training-management/matrix/{DRAFT}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    table = p.locator('table').first
    if table.count(): table.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    n = table.get_by_text(re.compile(r'\(clone test\)')).count()
    check('C1 the first draft of the new matrix has the 3 topics of the list as its own rows', n == 3, n)
    check('C2 nothing is shown "on top" any more for this version', p.get_by_text(re.compile(r'cũng áp dụng|also applies')).count() == 0)
    shot(p, '790-clone-new-matrix-starts-with-factory-topics')
    # the head took food hygiene out and the version now waits for the approver (admin)
    sql(f"delete from training_matrix_cells where row_id in (select id from training_matrix_rows where version_id='{DRAFT}' and topic_text like 'Vệ sinh an toàn thực phẩm%')")
    sql(f"delete from training_matrix_rows where version_id='{DRAFT}' and topic_text like 'Vệ sinh an toàn thực phẩm%'")
    sql(f"update training_matrix_versions set status='PENDING_APPROVAL' where id='{DRAFT}'")
    sql(f"insert into training_approval_assignments(id, object_type, object_id, step_code, assignee_user_id) select gen_random_uuid(), 'TRAINING_MATRIX_VERSION', '{DRAFT}', 'MATRIX_APPROVE', id from app_users where username='admin'")
    p.reload(wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    banner = p.get_by_text(re.compile(r'Có trong Danh mục chung toàn nhà máy nhưng không có trong phiên bản này \(1\)'))
    check('C3 the approver sees the topic missing against the list', banner.count() > 0 and p.get_by_text('Vệ sinh an toàn thực phẩm (clone test)').count() > 0)
    shot(p, '791-clone-approver-sees-missing-factory-topic')
    ctx.close(); br.close()
print(f'\n{sum(results)} of {len(results)} checks passed')
