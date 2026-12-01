"""DEV only (2026-12-01): the "+N" of the Work Positions opens a drawer, on the detail screen and in the window of the people list. Needs impact_detail_state.json. DEVPW from the environment.
Run:  DEVPW=... python ui_work_position_drawer.py <output folder>"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
S = json.load(open(os.path.join(HERE, 'impact_detail_state.json')))
LIST = "/training-management/document-impact-assessment"
ok = []


def check(label, cond):
    print(("PASS " if cond else "FAIL ") + label); ok.append(bool(cond))


def go(p, path, wait=6500):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    go(p, f"{LIST}/{S['qaLine']}")
    p.get_by_text(re.compile(r"^(People to Be Trained|Nhân viên cần đào tạo)(\s*\d+)?$", re.I)).last.click(); p.wait_for_timeout(2500)
    chip = p.locator("tbody tr").first.locator("button[aria-label]").first
    check("the +N chip is a button", chip.count() == 1)
    chip.click(); p.wait_for_timeout(1800)
    p.screenshot(path=f"{OUT}/314-drawer-work-positions-on-detail.png")
    d = p.get_by_role("dialog")
    check("a drawer opens with the positions of the person", d.count() >= 1 and d.first.inner_text().count("E2E-TEST") > 10)
    p.keyboard.press("Escape"); p.wait_for_timeout(1200)
    check("Escape closes the drawer", p.get_by_role("dialog").count() == 0)
    # the window of the people list: the drawer must open above it
    p.get_by_role("button", name=re.compile(r"^(Send the List of People|Gửi Danh sách Nhân viên cần Đào tạo|People to Be Trained|Nhân viên cần đào tạo)$")).last.click(); p.wait_for_timeout(3500)
    p.locator("[role=dialog] tbody tr").first.locator("button[aria-label]").first.click(); p.wait_for_timeout(1800)
    p.screenshot(path=f"{OUT}/315-drawer-work-positions-above-the-people-window.png")
    check("the drawer is shown above the window of the list (search box of the drawer is reachable)", p.get_by_placeholder(re.compile(r"Search Work Positions|Tìm vị trí công việc")).is_visible())
    br.close()
print("ALL PASS" if all(ok) else "SOME FAILED")
