"""DEV only (2026-11-30): screenshots of the Training Management screens in the order of SOP.0003, for the walkthrough "who does what, where".
One sign-in for the whole run (DEV login is rate limited). Password from DEVPW (never written). MFA code, if asked, is read from Mailhog.
Run:  DEVPW=... python shots_sop_walkthrough.py <output folder>"""
import os, sys, re, json, time, urllib.request
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
PW = os.environ["DEVPW"]
B = "http://localhost:3000"
USER = os.environ.get("SHOT_USER", "admin")

PAGES = [
    ("01-impact-assessment", "/training-management/document-impact-assessment", None),
    ("02-matrix-list", "/training-management/matrix", None),
    ("03-matrix-version", "/training-management/matrix/34d21fac-4024-4500-b0af-fb438f5ee2fd", None),
    ("04-requirements", "/training-management/requirements", None),
    ("05-activities", "/training-management/activities", None),
    ("06-activity-initial", "/training-management/activities/d7617033-9d41-4071-a4b6-62c576bd5918", None),
    ("07-activity-periodic", "/training-management/activities/bb05fc0a-a2e7-4508-bf00-cf51421b3c8e", None),
    ("08-number-log", "/training-management/number-allocation-log", None),
    ("09-tests-library", "/training-management/tests-library", None),
    ("10-job-assignments", "/training-management/job-assignments", None),
    ("11-specimen-signatures", "/training-management/specimen-signatures", None),
    ("12-records", "/training-management/records", None),
    ("13-record-exports", "/training-management/record-exports", None),
    ("14-personnel-reviews", "/training-management/personnel-reviews", None),
    ("15-compliance", "/training-management/compliance", None),
    ("16-my-training", "/training-management/my-training", None),
]


def mfa_code():
    for _ in range(10):
        data = json.load(urllib.request.urlopen("http://localhost:8025/api/v2/messages?limit=5"))
        for m in data.get("items", []):
            subject = (m.get("Content", {}).get("Headers", {}).get("Subject") or [""])[0]
            hit = re.search(r"(\d{6})", subject)
            if hit and "Verification" in subject:
                return hit.group(1)
        time.sleep(2)
    return None


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially(USER, delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    print("after login:", p.url)
    if "/login" in p.url:
        p.screenshot(path=OUT + "/_login_state.png")
        code = mfa_code()
        print("mfa code found:", bool(code))
        if code:
            box = p.locator("input").first
            box.press_sequentially(code, delay=40); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
            print("after mfa:", p.url)
    for name, path, _ in PAGES:
        p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
        p.wait_for_timeout(7000)
        c = p.get_by_role("button", name="Tiếp tục làm việc")
        if c.count():
            c.first.click(); p.wait_for_timeout(1500)
        p.screenshot(path=f"{OUT}/{name}.png")
        print(name, p.url)
    br.close()
