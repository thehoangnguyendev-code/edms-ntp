import json, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
S = sys.argv[1]; PW = open(S + "/pw.txt").read(); B = "http://localhost:3113"; API = "http://localhost:5100/api"
res = []
def check(n, ok, d=""): res.append(ok); print(("PASS " if ok else "FAIL ") + n + (" -- " + str(d)[:240] if d else ""))
sql = lambda q: subprocess.check_output(["docker","exec","eqms-postgres","psql","-U","eqms","-d","eqms_compare_clone","-Atc",q]).decode().strip()
def login(p, user, lang=None):
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(12000)
    p.locator("input").nth(0).press_sequentially(user, delay=30); p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
def go(p, path):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(5000)
    c = p.get_by_role("button", name="Continue Working")
    if c.count(): c.first.click(); p.wait_for_timeout(800)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1700, "height": 1100}); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))
    login(p, "admin"); go(p, "/settings/announcements/new")
    p.get_by_label("Title").fill("Planned maintenance tonight")
    p.get_by_label("Message").fill("The system will be unavailable from 22:00 to 23:30.")
    p.locator("[role=tab]:not([id^=sidebar-language])", has_text="Tiếng Việt").click(); p.wait_for_timeout(500)
    check("Vietnamese tab starts empty with a notice", p.get_by_text("everybody reads the English wording").count() == 1)
    p.get_by_role("button", name="Copy from English").click(); p.wait_for_timeout(300)
    check("Copy from English fills the fields", p.get_by_label("Title").input_value() == "Planned maintenance tonight")
    p.get_by_label("Title").fill("Bảo trì hệ thống tối nay"); p.get_by_label("Message").fill("Hệ thống sẽ ngừng hoạt động từ 22:00 đến 23:30.")
    p.screenshot(path=S + "/ann_vi_tab.png")
    p.locator("[role=tab]:not([id^=sidebar-language])", has_text="English").click(); p.wait_for_timeout(300)
    check("English tab keeps the English wording", p.get_by_label("Title").input_value() == "Planned maintenance tonight")
    p.get_by_role("button", name="Save", exact=True).click(); p.wait_for_timeout(5000)
    row = sql("select title, title_vi, message_vi from system_announcements order by created_at desc limit 1")
    check("both wordings saved", "Bảo trì hệ thống tối nay" in row and row.startswith("Planned maintenance tonight"), row)
    # one with a half Vietnamese wording is refused on the screen
    go(p, "/settings/announcements/new")
    p.get_by_label("Title").fill("Half"); p.get_by_label("Message").fill("Half message")
    p.locator("[role=tab]:not([id^=sidebar-language])", has_text="Tiếng Việt").click(); p.get_by_label("Title").fill("Chỉ có tiêu đề")
    p.get_by_role("button", name="Save", exact=True).click(); p.wait_for_timeout(1500)
    check("half Vietnamese wording is refused", sql("select count(*) from system_announcements where title='Half'") == "0" and p.get_by_text("needs a title and a message").count() >= 1)
    br.close()
    for user, lang, expect in [("author.test1", "vi", "Bảo trì hệ thống tối nay"), ("admin", "en", "Planned maintenance tonight")]:
        b2 = pw.chromium.launch(channel="msedge", headless=True); q = b2.new_page(viewport={"width": 1300, "height": 900})
        login(q, user); q.wait_for_timeout(8000)
        dialog = q.get_by_role("dialog")
        text = dialog.inner_text() if dialog.count() else ""
        check(f"{user} ({lang}) sees the wording of their language", expect in text, text[:120].replace("\n", " "))
        if user == "author.test1": q.screenshot(path=S + "/ann_shown_vi.png")
        b2.close()
    check("no page error", not errs, errs[:2])
print(f"\n{sum(res)}/{len(res)} passed")
