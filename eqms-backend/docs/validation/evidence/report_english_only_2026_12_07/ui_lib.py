import os, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
B = "http://localhost:3112"
PW = os.environ["CLONEPW"]
OUT = os.path.join(os.path.dirname(__file__), "screens")
res = []
def check(name, ok, detail=""):
    res.append(bool(ok)); print(("PASS " if ok else "FAIL ") + name + (" -- " + str(detail)[:240] if detail and not ok else ""), flush=True)
def shot(p, name, full=False):
    p.wait_for_timeout(700); p.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)
def dismiss(p):
    for n in ("Continue Working", "Tiếp tục làm việc"):
        c = p.get_by_role("button", name=n)
        if c.count(): c.first.click(); p.wait_for_timeout(600)
def login(p, user):
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(9000)
    p.locator("input").nth(0).press_sequentially(user, delay=25)
    p.locator("input[type=password]").press_sequentially(PW, delay=15)
    p.keyboard.press("Enter"); p.wait_for_timeout(9000); dismiss(p)
def go(p, path, wait=4500):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait); dismiss(p)
def body(p): return p.locator("main").inner_text() if p.locator("main").count() else p.locator("body").inner_text()
def set_lang(p, code):
    t = p.locator(f"[id^=sidebar-language][id$='{code}']")
    if t.count(): t.first.click(); p.wait_for_timeout(2000)
def browser():
    pw = sync_playwright().start()
    b = pw.chromium.launch(channel="msedge", headless=True)
    ctx = b.new_context(viewport={"width": 1500, "height": 1100}); p = ctx.new_page()
    return pw, b, p
def summary():
    print(f"\n{sum(res)}/{len(res)} passed"); return 0 if all(res) else 1
