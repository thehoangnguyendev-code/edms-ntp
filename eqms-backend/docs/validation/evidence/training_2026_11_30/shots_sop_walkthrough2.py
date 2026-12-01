"""DEV only (2026-11-30): second set of screenshots for the SOP.0003 walkthrough: the workflow page, the tabs of a training activity (planned and in progress), the dialogs that start the steps.
Same rules as shots_sop_walkthrough.py: one sign-in, DEVPW from the environment, nothing is saved or changed (dialogs are only opened and closed).
Run:  DEVPW=... python shots_sop_walkthrough2.py <output folder>"""
import os, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
PLANNED = "898f0199-39f4-4a35-8d11-d5a31f3b7c87"      # UNPLANNED, PLANNED
INITIAL = "d7617033-9d41-4071-a4b6-62c576bd5918"      # INITIAL, COMPLETED
PERIODIC = "bb05fc0a-a2e7-4508-bf00-cf51421b3c8e"     # PERIODIC, COMPLETED


def go(p, path, wait=7000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait)
    c = p.get_by_role("button", name="Tiếp tục làm việc")
    if c.count():
        c.first.click(); p.wait_for_timeout(1500)


def shot(p, name):
    p.screenshot(path=f"{OUT}/{name}.png"); print(name, p.url)


def tab(p, label, name):
    t = p.get_by_role("tab", name=label)
    if not t.count():
        t = p.get_by_text(label, exact=False)
    if t.count():
        t.first.click(); p.wait_for_timeout(3000); shot(p, name)
    else:
        print("no tab", label)


def dialog(p, button, name, close=("Hủy", "Huỷ", "Đóng", "Cancel")):
    b = p.get_by_role("button", name=button)
    if not b.count():
        print("no button", button); return
    b.first.click(); p.wait_for_timeout(3000); shot(p, name)
    for label in close:
        c = p.get_by_role("button", name=label)
        if c.count():
            c.first.click(); p.wait_for_timeout(800); break
    else:
        p.keyboard.press("Escape"); p.wait_for_timeout(800)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    print("after login:", p.url)
    go(p, "/training-management/workflow"); shot(p, "20-workflow-page")
    go(p, "/training-management/activities/" + PLANNED); shot(p, "21-activity-planned")
    tab(p, "Người Tham Gia", "22-activity-people")
    tab(p, "Tài Liệu Đào Tạo", "23-activity-materials")
    tab(p, "Đánh Giá", "24-activity-assessment")
    tab(p, "Chữ Ký", "25-activity-signatures")
    go(p, "/training-management/activities"); shot(p, "26-activities-list")
    dialog(p, "Hoạt động mới", "27-new-activity-dialog")
    go(p, "/training-management/requirements"); dialog(p, "Yêu cầu mới", "28-new-requirement-dialog")
    go(p, "/training-management/matrix"); dialog(p, "Ma trận mới", "29-new-matrix-dialog")
    go(p, "/training-management/personnel-reviews"); dialog(p, "Rà soát mới", "30-new-review-dialog")
    go(p, "/training-management/job-assignments"); dialog(p, "Phân công Công việc mới", "31-new-job-assignment-dialog")
    go(p, "/training-management/my-training"); shot(p, "32-my-training")
    br.close()
