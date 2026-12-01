"""DEV only (2026-11-30): third set of screenshots for the SOP.0003 walkthrough: the training screen of a revision, creating an activity, and the screens of each state of an activity
(prepare, approve, conduct, session workspace, QA confirmation). Nothing is saved or changed. DEVPW from the environment.
Run:  DEVPW=... python shots_sop_walkthrough3.py <output folder>"""
import os, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
PAGES = [
    ("40-revision-training", "/documents/revisions/training/03db8fb8-644f-406f-8f2e-1a230b6cfba4"),
    ("41-new-activity", "/training-management/activities/new"),
    ("42-activity-prepare", "/training-management/activities/898f0199-39f4-4a35-8d11-d5a31f3b7c87/prepare"),
    ("43-activity-approve", "/training-management/activities/db928f41-f0d7-4c36-8558-67f057c6cb62/approve"),
    ("44-activity-conduct", "/training-management/activities/366e87c1-c455-439d-b2ca-a7b0917ca0db/conduct"),
    ("45-session-workspace", "/training-management/activities/366e87c1-c455-439d-b2ca-a7b0917ca0db/sessions/57c423ae-2de5-49d3-b9ac-adf33f1cbada/workspace"),
    ("46-activity-confirm", "/training-management/activities/73d6598f-0146-4a43-ba17-9c04bf2f35f7/confirm"),
]
with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    print("after login:", p.url)
    for name, path in PAGES:
        p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
        p.wait_for_timeout(8000)
        c = p.get_by_role("button", name="Tiếp tục làm việc")
        if c.count():
            c.first.click(); p.wait_for_timeout(1500)
        p.screenshot(path=f"{OUT}/{name}.png"); print(name, p.url)
    # the assessment of one document: open the first document of the impact list
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/training-management/document-impact-assessment")
    p.wait_for_timeout(7000)
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1500)
    p.screenshot(path=f"{OUT}/47-impact-row-menu.png"); print("47 row menu")
    br.close()
