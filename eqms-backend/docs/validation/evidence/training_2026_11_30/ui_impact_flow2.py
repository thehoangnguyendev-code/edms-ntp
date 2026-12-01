"""DEV only (2026-12-01): second part of ui_impact_flow.py for a document that was already assessed (DOCNUM): open the list of people, send it to Document Control (signature), then show where the list
is seen: the impact screen and the Distribution List of the document. DEVPW from the environment, never written.   Run:  DOCNUM=SOP.10600 DEVPW=... python ui_impact_flow2.py <output folder>"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; NUM = os.environ["DOCNUM"]; B = "http://localhost:3000"


def go(p, path, wait=6000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait)
    c = p.get_by_role("button", name="Tiếp tục làm việc")
    if c.count():
        c.first.click(); p.wait_for_timeout(1200)


def shot(p, name):
    p.screenshot(path=f"{OUT}/{name}.png"); print("shot", name, p.url)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1500, "height": 1100})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    go(p, "/training-management/document-impact-assessment")
    p.locator("input[placeholder^='Search document']:visible").first.fill(NUM); p.wait_for_timeout(4000)
    shot(p, "70-list-after-assessment")
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    shot(p, "71-row-menu-after-assessment")
    p.get_by_text("Send the List of People", exact=True).first.click(); p.wait_for_timeout(3500)
    shot(p, "72-people-list-open")
    send = p.get_by_role("button", name=re.compile("Send to Document Control"))
    if send.count():
        send.first.click(); p.wait_for_timeout(2500)
        shot(p, "73-send-signature")
        p.locator("textarea:visible").last.fill("RUN30B send the list of people")
        p.get_by_placeholder("Enter your username").fill("admin")
        p.get_by_placeholder("Enter your password").fill(PW)
        p.get_by_role("button", name=re.compile("Sign & Confirm")).click(); p.wait_for_timeout(8000)
        shot(p, "74-list-sent")
    # where Document Control sees it: the Distribution List of the document
    p.keyboard.press("Escape"); p.wait_for_timeout(800)
    go(p, "/training-management/document-impact-assessment")
    p.locator("input[placeholder^='Search document']:visible").first.fill(NUM); p.wait_for_timeout(4000)
    shot(p, "75-list-after-send")
    p.locator("tbody tr").first.get_by_text(NUM).first.click(); p.wait_for_timeout(7000)
    shot(p, "76-document-detail")
    tab = p.get_by_role("tab", name=re.compile("Distribution List"))
    if tab.count():
        tab.first.click(); p.wait_for_timeout(4000)
        shot(p, "77-distribution-list-tab")
    br.close()
