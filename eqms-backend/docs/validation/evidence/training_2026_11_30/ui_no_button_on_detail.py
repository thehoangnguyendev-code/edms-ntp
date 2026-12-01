"""DEV only (2026-12-01): the row menu of All Documents and the document detail no longer offer Edit Distribution List. Opens only; changes nothing. DEVPW from the environment, never written.
Run:  DEVPW=... python ui_no_button_on_detail.py <output folder>"""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"


def go(p, path, wait=7000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait)
    c = p.get_by_role("button", name="Tiếp tục làm việc")
    if c.count():
        c.first.click(); p.wait_for_timeout(1200)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1500, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    go(p, "/documents/all")
    p.locator("tbody tr").first.locator("button[aria-label='More actions'], button").last.click(); p.wait_for_timeout(1200)
    p.screenshot(path=f"{OUT}/95-row-menu.png")
    print("row menu has 'Edit Distribution List':", p.get_by_text("Edit Distribution List").count())
    p.keyboard.press("Escape")
    go(p, "/documents/ruFAV3Jy26ky?tab=distribution")
    p.screenshot(path=f"{OUT}/96-detail-distribution-tab.png")
    print("detail has 'Edit Distribution List':", p.get_by_text("Edit Distribution List").count())
    print("detail buttons:", [t for t in p.get_by_role("button").all_inner_texts() if t.strip()][:12])
    br.close()
