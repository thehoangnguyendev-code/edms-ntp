"""DEV only (2026-12-01): Document Control sees the NAMES of the people to be trained from the Distribution List tab of the document (read only), and the signature reason is the basis of the assessment.
Opens only; changes nothing. DEVPW from the environment, never written. Run:  DEVPW=... python ui_dc_sees_people.py <output folder>"""
import os, sys, re
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
URL = "/documents/ruFAV3Jy26ky?tab=distribution"      # SOP.10600, assessed and sent by the earlier run

with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    for user, tag in (("admin", "80-admin"), ("dco.test1", "81-dco")):
        ctx = br.new_context(viewport={"width": 1500, "height": 1000})
        p = ctx.new_page()
        p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
        p.locator("input").nth(0).press_sequentially(user, delay=30)
        p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
        print(user, "after login:", p.url)
        p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", URL)
        p.wait_for_timeout(7000)
        c = p.get_by_role("button", name="Tiếp tục làm việc")
        if c.count():
            c.first.click(); p.wait_for_timeout(1200)
        p.screenshot(path=f"{OUT}/{tag}-tab.png")
        count = p.locator("tbody").get_by_role("button", name="3")
        print(user, "count is a button:", count.count())
        if count.count():
            count.first.click(); p.wait_for_timeout(4000)
            p.screenshot(path=f"{OUT}/{tag}-people.png")
            print(user, "names visible:", p.get_by_text("Trainee Test 1").count())
        ctx.close()
    br.close()
