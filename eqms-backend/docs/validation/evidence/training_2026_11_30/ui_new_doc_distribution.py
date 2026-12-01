"""DEV only (2026-12-01): the Distribution List tab of a document being created: nothing ticked beforehand, a reminder, Next Step disabled until the person ticks a department.
Nothing is saved (the form is only opened and ticked). DEVPW from the environment, never written. Run:  DEVPW=... python ui_new_doc_distribution.py <output folder>"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"

with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1500, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/documents/all/new")
    p.wait_for_timeout(7000)
    c = p.get_by_role("button", name="Tiếp tục làm việc")
    if c.count():
        c.first.click(); p.wait_for_timeout(1200)
    p.get_by_role("tab", name=re.compile("Distribution List")).first.click(); p.wait_for_timeout(3500)
    p.screenshot(path=f"{OUT}/90-new-document-nothing-ticked.png")
    boxes = p.locator("tbody, [role=checkbox], input[type=checkbox]")
    ticked = p.locator("input[type=checkbox]:checked").count()
    print("ticked on open:", ticked)
    print("reminder shown:", p.get_by_text(re.compile("Tick at least one department")).count())
    nxt = p.get_by_role("button", name=re.compile("Next Step")).first
    print("Next Step disabled:", nxt.is_disabled())
    p.get_by_label("Select Quality Assurance").check(force=True); p.wait_for_timeout(1500)
    p.screenshot(path=f"{OUT}/91-new-document-one-ticked.png")
    print("ticked after click:", p.locator("input[type=checkbox]:checked").count(), "| reminder:", p.get_by_text(re.compile("Tick at least one department")).count())
    br.close()
