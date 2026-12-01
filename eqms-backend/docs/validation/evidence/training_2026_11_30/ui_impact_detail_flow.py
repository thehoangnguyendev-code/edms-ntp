"""DEV only (2026-12-01): screenshots of the Document Impact Assessment detail (DEC-TRAINING-2026-12-01-02).
Needs impact_detail_state.json from e2e_impact_detail_api.py. DEVPW from the environment, never written. One login for each person (admin: all departments; uat31.head.qc: own department only).
Run:  DEVPW=... python ui_impact_detail_flow.py <output folder>"""
import json, os, re, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
os.makedirs(OUT, exist_ok=True)
S = json.load(open(os.path.join(HERE, 'impact_detail_state.json')))
LIST = "/training-management/document-impact-assessment"
results = []


def check(label, ok):
    print(("PASS " if ok else "FAIL ") + label); results.append(ok)


def otp_from_mailhog(user):
    end = time.time() + 40
    while time.time() < end:
        data = json.load(urllib.request.urlopen(f"http://localhost:8025/api/v2/search?kind=to&query={urllib.parse.quote(user + '@example.local')}&limit=5"))
        for m in data.get("items", []):
            m6 = re.search(r"\b(\d{6})\b", m["Content"].get("Body", ""))
            if m6: return m6.group(1)
        time.sleep(2)
    return None


def login(p, user):
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially(user, delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    if p.locator("input[autocomplete=one-time-code], input[inputmode=numeric]").count():
        code = otp_from_mailhog(user); print("MFA code needed for", user, "->", "found" if code else "NOT found")
        if code: p.locator("input[autocomplete=one-time-code], input[inputmode=numeric]").first.press_sequentially(code, delay=40); p.keyboard.press("Enter"); p.wait_for_timeout(8000)


def go(p, path, wait=6500):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait)


def shot(p, name):
    p.screenshot(path=f"{OUT}/{name}.png"); print("shot", name)


def tab(p, *names):
    p.get_by_text(re.compile(r"^(" + "|".join(names) + r")(\s*\d+)?$", re.I)).last.click(); p.wait_for_timeout(2500)


def search(p, text):
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(text); p.wait_for_timeout(4000)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    # ------------------------------------------------------------------ the person who may see all departments (the Document Control profile)
    p = br.new_page(viewport={"width": 1600, "height": 1000}); login(p, "admin")
    go(p, LIST); search(p, S["number"])
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    shot(p, "300-admin-list-row-menu-view-details")
    check("the row menu offers 'View Details'", p.get_by_text(re.compile(r"^(View Details|Xem chi tiết)$", re.I)).count() > 0)
    p.keyboard.press("Escape")
    go(p, f"{LIST}/{S['qaLine']}")
    shot(p, "301-detail-overview")
    check("the detail opens with its title", p.get_by_text(re.compile(r"Chi tiết Đánh giá tác động Tài liệu|Document Impact Assessment Details")).count() > 0)
    tab(p, "Nhân viên cần đào tạo", "People to Be Trained"); shot(p, "302-detail-tab-people")
    tab(p, "Lịch sử đánh giá", "Assessment History"); shot(p, "303-detail-tab-assessment-history")
    check("three assessments are listed", p.locator("tbody tr").count() == 3)
    check("the reason of the signed assessment is shown", p.get_by_text("Editorial change only").count() > 0)
    p.locator("tbody tr").nth(1).get_by_role("button").last.click(); p.wait_for_timeout(3500)
    shot(p, "304-modal-list-it-replaced")
    check("the replaced list shows the person added by hand", p.get_by_text("Covers the night shift").count() > 0)
    p.keyboard.press("Escape"); p.wait_for_timeout(800)
    if p.get_by_role("dialog").count(): p.get_by_role("dialog").get_by_role("button").last.click(); p.wait_for_timeout(800)
    tab(p, "Danh sách đã gửi", "Lists Sent"); shot(p, "305-detail-tab-lists-sent")
    p.locator("tbody tr").first.get_by_role("button").last.click(); p.wait_for_timeout(3500); shot(p, "306-modal-list-as-sent")
    p.keyboard.press("Escape"); p.wait_for_timeout(800)
    if p.get_by_role("dialog").count(): p.get_by_role("dialog").get_by_role("button").last.click(); p.wait_for_timeout(800)
    tab(p, "Nhật ký kiểm toán", "Audit Trail"); p.wait_for_timeout(3000); shot(p, "307-detail-tab-audit-trail")
    # the QC line, which the person may open (all departments) but cannot assess
    go(p, f"{LIST}/{S['qcLine']}"); shot(p, "308-detail-other-department-all-departments-level")
    check("no 'Assess' button on another department's line", p.get_by_role("button", name=re.compile(r"^(Assess Impact|Assess Again|Đánh giá tác động|Đánh giá lại)$")).count() == 0)
    # a narrow screen
    p.set_viewport_size({"width": 390, "height": 900}); go(p, f"{LIST}/{S['qaLine']}", 5000); shot(p, "309-detail-narrow-screen")
    p.set_viewport_size({"width": 1600, "height": 1000})
    p.context.close()

    # ------------------------------------------------------------------ a head of another department (own department only)
    p = br.new_page(viewport={"width": 1600, "height": 1000}); login(p, "uat31.head.qc")
    go(p, LIST); search(p, S["number"])
    shot(p, "310-head-qc-list-own-department-qc")
    p.get_by_role("combobox").first.click(); p.wait_for_timeout(1200)
    p.get_by_text(re.compile(r"^(Quality Assurance|Đảm bảo Chất lượng)$")).last.click(); p.wait_for_timeout(5000)
    shot(p, "311-head-qc-list-department-qa-read-only")
    check("the QA line is listed for the head of QC", p.locator("tbody tr").count() >= 1 and S["number"] in p.locator("tbody").inner_text())
    check("... and it has no menu (nothing to open or do)", p.locator("tbody tr").first.locator("button[aria-label]").count() == 0)
    go(p, f"{LIST}/{S['qaLine']}", 7000); shot(p, "312-head-qc-typed-address-of-qa-detail-refused")
    check("the typed address of another department shows the refusal and no data", p.get_by_role("alert").count() > 0 and "SOP" not in p.locator("main").inner_text()[:2000].replace(S["number"], "X") + "")
    go(p, f"{LIST}/{S['qcLine']}", 7000); shot(p, "313-head-qc-own-line-detail")
    check("the own line opens", p.get_by_text(re.compile(r"Chi tiết Đánh giá tác động Tài liệu|Document Impact Assessment Details")).count() > 0)
    br.close()
print("\nALL PASS" if all(results) else "\nSOME FAILED")
