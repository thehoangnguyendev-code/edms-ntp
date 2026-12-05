"""Phase D (removal of the old backup module): the screens that stay or were touched, driven in Edge against the isolated stack (Vite :3112 -> backend :5100 -> scratch clone).
One sign-in per run. Usage: python b_ui_screens.py <out_dir> <part>; part = admin | approve | vi. Password: env CLONEPW (throwaway, clone only).
Prints PASS/FAIL per check; screenshots go to <out_dir>."""
import os, sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
OUT, PART = sys.argv[1], sys.argv[2]
B = "http://localhost:3112"
PW = os.environ["CLONEPW"]
res, errs = [], []


def check(name, ok, detail=""):
    res.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + (" -- " + str(detail)[:240] if detail else ""))


def shot(p, name, full=False):
    p.wait_for_timeout(600)
    p.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)


def login(p, user):
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(9000)
    p.locator("input").nth(0).press_sequentially(user, delay=25)
    p.locator("input[type=password]").press_sequentially(PW, delay=15)
    p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    dismiss(p)


def dismiss(p):
    for name in ("Continue Working", "Tiếp tục làm việc"):
        c = p.get_by_role("button", name=name)
        if c.count():
            c.first.click(); p.wait_for_timeout(600)


def set_lang(p, code):
    """Picks the language tab of the sidebar (code en|vi); returns the code that was selected before."""
    tabs = p.locator("[id^=sidebar-language]")
    before = ""
    for i in range(tabs.count()):
        if tabs.nth(i).get_attribute("aria-selected") == "true":
            before = "vi" if "vi" in (tabs.nth(i).get_attribute("id") or "")[-4:] else "en"
    t = p.locator(f"[id^=sidebar-language][id$='{code}']")
    if t.count():
        t.first.click(); p.wait_for_timeout(2000)
    else:
        print("language tab not found:", [tabs.nth(i).get_attribute("id") for i in range(tabs.count())])
    return before


def go(p, path, wait=4500):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait); dismiss(p)


def body(p):
    return p.locator("main").inner_text() if p.locator("main").count() else p.locator("body").inner_text()


def api_status(p):
    return p.evaluate("async () => (await (await fetch('/api/system/maintenance-status')).json())")


def run(p):
    bad = []
    p.on("response", lambda r: bad.append(f"{r.status} {r.url}") if "/api/" in r.url and r.status >= 400 else None)
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(9000)
    shot(p, "01_sign_in")
    check("sign-in page opens without a maintenance countdown", "maintenance starts" not in body(p).lower())
    check("maintenance status endpoint answers without a session", api_status(p) == {"maintenanceMode": False}, api_status(p))
    login(p, "admin")
    set_lang(p, "en")
    go(p, "/dashboard", 8000); shot(p, "02_dashboard")
    check("dashboard opens", "Dashboard" in body(p) or "Good " in body(p), body(p)[:80])
    for path, name, title in (
        ("/backup-restore/overview", "03_backup_overview", "Backup Overview"),
        ("/backup-restore/history", "04_backup_history", "Backup History"),
        ("/backup-restore/restore-records", "05_restore_records", "Restore Records"),
        ("/settings/administration/backup/monitoring", "06_monitoring_settings", "Backup Monitoring Settings"),
    ):
        go(p, path); shot(p, name)
        check(title + " opens", title in body(p), body(p)[:100])
    for old, title in (("/backup-restore/backups", "Backup Overview"), ("/backup-restore/production-restores", "Backup Overview"),
                       ("/settings/administration/backup/policy", "Backup Monitoring Settings")):
        go(p, old)
        check(f"old address {old} leads to {title}", title in body(p), p.url)
    for path, name, title in (
        ("/report/template-management", "07_report_templates", "Template"),
        ("/report/history", "08_report_run_history", "Run"),
        ("/report", "09_reports", "Report"),
        ("/settings/notifications", "10_notifications_admin", "Notification"),
        ("/security/permission-sets", "11_permission_sets", "Permission"),
        ("/settings/object-numbering", "12_object_numbering", "Numbering"),
        ("/audit-trail", "13_audit_trail", "Audit"),
    ):
        go(p, path, 6000); shot(p, name)
        t = body(p)
        check(f"{path} opens without an error", title in t and "something went wrong" not in t.lower() and "REPORT_SOURCE" not in t, t[:100])
    go(p, "/report/template-management", 6000)
    t = body(p)
    check("report templates: the activity report is listed, the removed runs report is not", "Backup and Restore Activity" in t or "RPT.00" in t, t[:200])
    check("report templates: no Backup and Restore Runs", "Backup and Restore Runs" not in t)
    go(p, "/dashboard", 8000)
    edit = p.get_by_role("button", name="Edit Layout")
    if not edit.count():
        edit = p.get_by_role("button", name="Customize")
    if edit.count():
        edit.first.click(); p.wait_for_timeout(800)
        p.get_by_role("button", name="Widget Library").first.click(); p.wait_for_timeout(1500)
        d = p.get_by_role("dialog").inner_text(); shot(p, "14_widget_library")
        check("widget library has no backup cards", "Backup" not in d, d[:150])
        p.keyboard.press("Escape")
    else:
        print("NOTE edit-layout button not found:", [b for b in p.locator("main button").all_inner_texts()][:20])
    set_lang(p, "vi"); go(p, "/backup-restore/overview", 6000); shot(p, "15_overview_vi")
    set_lang(p, "en")
    print("API answers >= 400 during the run:")
    for line in sorted(set(bad)):
        print("   ", line)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    p = ctx.new_page()
    p.on("pageerror", lambda e: errs.append(str(e)))
    try:
        run(p)
    finally:
        check("no page errors", not errs, errs[:3])
        br.close()
print(f"{sum(res)}/{len(res)}")
