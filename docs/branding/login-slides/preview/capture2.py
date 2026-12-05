"""DEV only: real screens for the sign-in slides. One login (admin). Vietnamese by rewriting the localization answer in this browser only.
Before each shot the test texts of DEV are replaced on the page (not on the server) with sample names, the DEV badge is hidden.
DEVPW from the environment, never written. The shots go to the work folder (SLIDES_WORK, by default the folder eqms-login-slides in the temporary folder), not into the repository.
With no argument only the screens the slides use (slides2.json) are taken."""
import json, os, re, sys, tempfile
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('SLIDES_WORK') or os.path.join(tempfile.gettempdir(), 'eqms-login-slides')
OUT = os.path.join(WORK, 'shots2'); os.makedirs(OUT, exist_ok=True)
EV = r'd:\edms-project\eqms-backend\docs\validation\evidence\training_2026_12_02\state.json'
S = json.load(open(EV))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
ONLY = set(sys.argv[1:]) or {d['shot'] for s in json.load(open(os.path.join(HERE, 'slides2.json'), encoding='utf-8')) for d in s['devices']}

CLEAN = r"""
(() => {
  const titles = ['Vệ sinh máy dập viên','Thay trang phục vào khu vực sạch cấp C','Kiểm tra cân hằng ngày','Xử lý sai lệch','Kiểm soát thay đổi',
    'Lấy mẫu nguyên liệu ban đầu','Hiệu chuẩn thiết bị','Xử lý kết quả ngoài tiêu chuẩn','Thanh quang dây chuyền','Xử lý khiếu nại','Đánh giá nhà cung cấp','Bảo trì phòng sạch'];
  let t = 0;
  const pairs = [
    [/UAT31-005/g, 'NTP.0231'],
    [/RUN\d+[A-Z]?\s+[\w ]*?\d{4,}(_[\d.]+)?/g, () => titles[(t++) % titles.length]],
    [/^\s*(RUN|UAT)\d+[A-Z]?\b.*$/g, () => titles[(t++) % titles.length]],
    [/\s*\(test\)/gi, ''], [/Tạm UI QC/g, 'Nguyễn Thị Lan'],
    [/Nguyen The Hoang/g, 'Trần Minh Anh'], [/DCO Test 1/g, 'Lê Thu Hà'], [/Approver Test 1/g, 'Phạm Quốc Bảo'],
    [/TEST-DCO-01/g, 'NTP.0214'], [/\s*\(UAT\)/g, ''], [/TM-MOCK-QC/g, 'TM-QC'], [/Phiên bản 34/g, 'Phiên bản 4'],
    [/Injection WS/g, 'Phân xưởng Tiêm'], [/EQMS - Audit e2e/g, 'EQMS - Audit Trail Review'], [/uat31\.[\w.]+/g, 'nhanvien.qc'],
    [/Ph[aạ][nm] Ng[oọ]c Huy[eề]n/g, 'Phạm Ngọc Linh'], [/Trần Thị Bình/g, 'Trần Thị Mai'], [/Tạ Văn Hùng/g, 'Trần Minh Anh'],
  ];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) { let v = n.nodeValue; for (const [re, to] of pairs) v = v.replace(re, to); if (v !== n.nodeValue) n.nodeValue = v; }
  for (const el of document.querySelectorAll('input,textarea')) {
    let v = el.value || ''; const o = v; for (const [re, to] of pairs) v = v.replace(re, to);
    if (v !== o) { el.value = v; el.setAttribute('value', v); }
  }
  for (const el of document.querySelectorAll('span,div,p')) {
    const s = (el.textContent || '').trim();
    if (s === 'DEV' && el.children.length === 0) el.style.visibility = 'hidden';
    if (s === 'NT' && el.children.length === 0) el.textContent = 'TA';
  }
})();
"""


def vi(route):
    r = route.fetch()
    try:
        body = r.json(); body['language'] = 'vi'
        route.fulfill(response=r, body=json.dumps(body), headers={**r.headers, 'content-type': 'application/json'})
    except Exception:
        route.fulfill(response=r)


def to_table(p, offset=110):
    p.evaluate("""(off) => { const t = document.querySelector('table, [role=table]'); if (!t) return;
      t.scrollIntoView({block:'start'}); let s = t.parentElement; while (s && s.scrollHeight <= s.clientHeight + 2) s = s.parentElement;
      (s || document.scrollingElement).scrollBy(0, -off); }""", offset)


def tab(p, rx):
    t = p.get_by_role('tab', name=re.compile(rx, re.I))
    (t.first if t.count() else p.get_by_text(re.compile(rx, re.I)).first).click(); p.wait_for_timeout(3500)


SHOTS = [
    # name, viewport, path, action
    ('d-documents', (1440, 900), '/documents/all', lambda p: to_table(p, 150)),
    ('d-revision', (1440, 900), f"/documents/revisions/{S['revisionId']}", None),
    ('d-revision-training', (1440, 900), f"/documents/revisions/{S['revisionId']}", lambda p: tab(p, r'Thông tin đào tạo')),
    ('d-matrix', (1440, 900), '/training-management/matrix', None),
    ('d-activity', (1440, 900), f"/training-management/activities/{S['activityId']}", lambda p: tab(p, r'Người tham gia')),
    ('d-impact', (1440, 900), '/training-management/document-impact-assessment', lambda p: to_table(p, 150)),
    ('d-audit', (1440, 900), '/audit-trail', lambda p: to_table(p, 150)),
    ('d-reports', (1440, 900), '/report/templates', lambda p: to_table(p, 150)),
    ('d-dashboard', (1440, 900), '/dashboard', None),
    ('t-matrix', (1180, 820), '/training-management/matrix', None),
    ('t-reports', (1180, 820), '/report/templates', lambda p: to_table(p, 150)),
    ('t-audit', (1180, 820), '/audit-trail', lambda p: to_table(p, 150)),
    ('t-activity', (1180, 820), f"/training-management/activities/{S['activityId']}", lambda p: tab(p, r'Người tham gia')),
    ('v-activity', (834, 1194), f"/training-management/activities/{S['activityId']}", lambda p: tab(p, r'Người tham gia')),
    ('v-matrix', (834, 1194), '/training-management/matrix', None),
    ('v-revision-training', (834, 1194), f"/documents/revisions/{S['revisionId']}", lambda p: tab(p, r'Thông tin đào tạo')),
    ('p-documents', (390, 844), '/documents/all', lambda p: to_table(p, 60)),
    ('p-mytraining', (390, 844), '/training-management/my-training', None),
    ('p-notifications', (390, 844), '/notifications', None),
    ('p-dashboard', (390, 844), '/dashboard', None),
    ('p-activity', (390, 844), f"/training-management/activities/{S['activityId']}", None),
]

with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.route('**/auth/me/localization-settings', vi)
    p.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    for name, (w, h), path, act in SHOTS:
        if ONLY and name not in ONLY: continue
        p.set_viewport_size({'width': w, 'height': h})
        p.goto(B + path, wait_until='domcontentloaded'); p.wait_for_timeout(6500)
        try:
            if act: act(p)
        except Exception as e:
            print('  action failed', name, str(e)[:120])
        p.wait_for_timeout(1200)
        p.evaluate(CLEAN); p.wait_for_timeout(300)
        p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)
    br.close()
print('shots in', OUT)
