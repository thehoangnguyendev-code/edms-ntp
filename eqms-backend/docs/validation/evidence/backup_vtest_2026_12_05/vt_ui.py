"""Screens of the virtual backup/restore test (own stack on :53000). Usage: python vt_ui.py <part> [arg]. One sign-in per run.
env: CLONEPW (throwaway), SHOTS (folder), KEYFILE (where the report key of the virtual system is put)."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
B, PW, OUT = "http://localhost:53000", os.environ["CLONEPW"], os.environ["SHOTS"]
PART = sys.argv[1]


def dismiss(p):
    for n in ("Continue Working", "Tiếp tục làm việc"):
        c = p.get_by_role("button", name=n)
        if c.count():
            c.first.click(); p.wait_for_timeout(500)


def go(p, path, wait=5000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait); dismiss(p)


def shot(p, name, full=False, **kw):
    p.wait_for_timeout(700); p.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full, **kw); print("shot", name)


def login(p, user):
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(15000)
    p.locator("input").nth(0).press_sequentially(user, delay=25)
    p.locator("input[type=password]").press_sequentially(PW, delay=15)
    p.keyboard.press("Enter"); p.wait_for_timeout(12000); dismiss(p)
    t = p.locator("[id^=sidebar-language][id$='vi']")
    if t.count():
        t.first.click(); p.wait_for_timeout(2500)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1440, "height": 1100})
    p.set_default_timeout(30000)
    login(p, "quality.lead1" if PART == "approve" else "admin")
    if PART == "setup":
        go(p, "/backup-restore/overview", 8000); shot(p, "01_overview_before_backup", True)
        go(p, "/settings/administration/backup/monitoring", 7000)
        p.locator("main textarea").first.fill(sys.argv[2])
        p.get_by_role("button", name="Lưu thay đổi").click(); p.wait_for_timeout(1500)
        d = p.get_by_role("dialog"); d.locator("textarea").first.fill("Kiểm thử môi trường ảo: cho phép mạng của máy chạy sao lưu.")
        d.get_by_role("button", name="Lưu", exact=True).click(); p.wait_for_timeout(3500)
        p.get_by_role("button", name=re.compile("^(Tạo khoá|Tạo khóa|Make the Key)")).first.click(); p.wait_for_timeout(1500)
        d = p.get_by_role("dialog"); d.locator("textarea").first.fill("Kiểm thử môi trường ảo: tạo khoá báo cáo.")
        d.locator("button").last.click(); p.wait_for_timeout(4000)
        d = p.get_by_role("dialog")
        text = d.inner_text() + " " + " ".join(d.locator("input").nth(i).input_value() for i in range(d.locator("input").count()))
        key = max(re.findall(r"[A-Za-z0-9_\-+/=]{24,}", text), key=len)
        open(os.environ["KEYFILE"], "w").write(key)
        shot(p, "02_report_key_made", mask=[d.get_by_text(key), d.locator("input")])
        d.locator("button").last.click(); p.wait_for_timeout(2000)
        shot(p, "03_monitoring_settings", True)
    elif PART == "after":
        go(p, "/backup-restore/overview", 8000); shot(p, sys.argv[2] + "_overview", True)
        go(p, "/backup-restore/history", 6000); shot(p, sys.argv[2] + "_history")
    elif PART == "docs":
        go(p, "/documents/all", 8000); print(p.url); shot(p, sys.argv[2])
    elif PART in ("record", "approve"):
        t = p.locator("[id^=sidebar-language][id$='en']")
        t.first.click(); p.wait_for_timeout(2500)
        if PART == "record":
            go(p, "/backup-restore/restore-records", 6000)
            p.get_by_role("button", name="Record Restore").click(); p.wait_for_timeout(2500)
            d = p.get_by_role("dialog")
            d.get_by_text("Select a report").first.click(); p.wait_for_timeout(800)
            opts = p.get_by_role("option"); print(opts.all_inner_texts())
            opts.filter(has_text=sys.argv[2]).first.click(); p.wait_for_timeout(800)
            d.locator("textarea").nth(0).fill("Virtual test: documents damaged on purpose; restored to the point in time before the damage.")
            d.locator("textarea").nth(1).fill("Fingerprint compared: document names identical, marker before T kept, marker after T gone.")
            shot(p, "16_record_restore_dialog")
            d.get_by_role("button", name="Record", exact=True).click(); p.wait_for_timeout(6000)
            print(p.url); shot(p, "17_record_pending", True)
            go(p, "/backup-restore/restore-records", 5000); shot(p, "17b_records_list")
        else:
            go(p, "/backup-restore/restore-records", 6000)
            p.locator("main tbody tr").filter(has_text="RSR-").first.click(); p.wait_for_timeout(5000)
            p.get_by_role("button", name="Approve").click(); p.wait_for_timeout(2500)
            d = p.get_by_role("dialog")
            d.locator("textarea").first.fill("Virtual test evidence reviewed. Restore verified. Approved.")
            d.locator("input:not([type=password])").first.fill("quality.lead1")
            d.locator("input[type=password]").fill(PW)
            shot(p, "18_esign_approve")
            d.get_by_role("button", name="Sign & Confirm").click(); p.wait_for_timeout(7000)
            shot(p, "19_record_approved", True)
    br.close()
