"""DEV only (2026-12-01): the look of the dialog "People to be trained": Add People on the right with a plus icon, a column Email. Opens only. DEVPW from the environment.
Run:  DOCNUM=SOP.10601 DEVPW=... python ui_people_dialog_look.py <output folder>"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; NUM = os.environ["DOCNUM"]; B = "http://localhost:3000"
with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/training-management/document-impact-assessment")
    p.wait_for_timeout(7000)
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(NUM); p.wait_for_timeout(4000)
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    p.get_by_text(re.compile(r"(Send the List of People|danh sách người)", re.I)).last.click(force=True); p.wait_for_timeout(4000)
    p.screenshot(path=f"{OUT}/97-people-dialog-look.png"); print("shot 97")
    br.close()
