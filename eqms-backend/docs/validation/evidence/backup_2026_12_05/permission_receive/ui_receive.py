"""Backup alert receiver by permission (V924), in Edge against the isolated stack (:3112 -> :5100 -> scratch clone).
Usage: python ui_receive.py <out_dir> <admin|receiver>. Password: env CLONEPW (throwaway, clone only). One sign-in per run."""
import os, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
OUT, PART = sys.argv[1], sys.argv[2]
B, PW = "http://localhost:3112", os.environ["CLONEPW"]


def dismiss(p):
    for name in ("Continue Working", "Tiếp tục làm việc"):
        c = p.get_by_role("button", name=name)
        if c.count():
            c.first.click(); p.wait_for_timeout(600)


def go(p, path, wait=5000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait); dismiss(p)


def shot(p, name, full=False):
    p.wait_for_timeout(800); p.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full); print("shot", name)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1440, "height": 900})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(9000)
    p.locator("input").nth(0).press_sequentially("admin" if PART == "admin" else "author.test1", delay=25)
    p.locator("input[type=password]").press_sequentially(PW, delay=15)
    p.keyboard.press("Enter"); p.wait_for_timeout(9000); dismiss(p)
    if PART == "admin":
        for i, name in enumerate(("Test Backup Alert Receiver", "System Administration"), 1):
            go(p, "/security/permission-sets")
            box = p.locator("main input:visible").first
            box.fill(name); p.wait_for_timeout(2500)
            p.locator("main tbody tr").filter(has_text=name).first.click(); p.wait_for_timeout(3500)
            p.get_by_role("tab", name="Permissions").or_(p.get_by_role("button", name="Permissions")).first.click(); p.wait_for_timeout(2500)
            mod = p.locator("main").get_by_text("Backup & Restore", exact=False)
            print("url", p.url, "| backup headings", mod.count())
            if not p.locator("main").get_by_text("Receive Backup Alerts").count() and mod.count():
                mod.first.click(); p.wait_for_timeout(1500)
            r = p.locator("main").get_by_text("Receive Backup Alerts")
            print("Receive Backup Alerts shown:", r.count())
            if r.count():
                r.first.scroll_into_view_if_needed()
            shot(p, f"0{i}_permission_set_{'receiver' if i == 1 else 'system_admin'}")
    else:
        go(p, "/notifications", 6000); shot(p, "03_receiver_notifications")
        go(p, "/backup-restore/overview", 7000); shot(p, "04_receiver_backup_overview", full=True)
        go(p, "/settings/administration/backup/monitoring", 5000); print("settings url", p.url); shot(p, "05_receiver_settings_refused")
    br.close()
