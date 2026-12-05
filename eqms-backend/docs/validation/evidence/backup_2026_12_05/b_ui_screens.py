"""Phase B screens of backup monitoring, driven in Edge against the isolated stack (Vite :3112 -> backend :5100 -> scratch clone).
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


def admin(p):
    login(p, "admin")
    before = set_lang(p, "en")
    print("language before:", before)
    go(p, "/backup-restore/overview", 6000)
    text = body(p)
    check("Backup Overview opens with its title", "Backup Overview" in text, text[:120])
    for label in ("Nightly Database Backup", "Nightly Files Backup", "WAL Archive", "Copy to NAS2", "NAS1 Space", "NAS2 Space", "Restore Rehearsal", "Report Key"):
        check(f"overview shows the check {label}", label in text)
    check("no UUID is shown", not any(len(w) == 36 and w.count("-") == 4 for w in text.split()))
    shot(p, "B01_overview_admin", full=True)
    # the sidebar group
    side = p.locator("nav, aside").first
    check("menu shows the three new entries", all(x in p.locator("body").inner_text() for x in ("Backup Overview", "Backup History", "Restore Records")))
    go(p, "/backup-restore/history", 5000)
    text = body(p)
    check("Backup History lists the received reports", "BKR-2026-" in text, text[:160])
    shot(p, "B02_history")
    p.get_by_text("BKR-2026-00004", exact=True).first.click(); p.wait_for_timeout(4000)
    text = body(p)
    check("Backup Report Details opens", "Backup Report Details" in text and "BKR-2026-00004" in text, text[:160])
    shot(p, "B03_report_detail_files_warning", full=True)
    go(p, "/backup-restore/restore-records", 5000)
    shot(p, "B04_restore_records_before")
    p.get_by_role("button", name="Record Restore").click(); p.wait_for_timeout(2500)
    dlg = p.get_by_role("dialog")
    check("Record Restore dialog opens", dlg.count() and "Record Restore" in dlg.inner_text())
    dlg.get_by_text("Select a report").first.click(); p.wait_for_timeout(800)
    opt = p.get_by_role("option").filter(has_text="Rehearsal")
    check("the rehearsal report is offered", opt.count() >= 1, p.get_by_role("option").all_inner_texts()[:3])
    opt.first.click(); p.wait_for_timeout(800)
    # Record without a reason: refused on the screen
    dlg.get_by_role("button", name="Record", exact=True).click(); p.wait_for_timeout(800)
    check("recording without a reason is refused", "Give the reason for the restore." in dlg.inner_text())
    dlg.locator("textarea").nth(0).fill("Planned restore rehearsal of December 2026 (Phase B test on the clone).")
    dlg.locator("textarea").nth(1).fill("verify.json read: PASSED_WITH_EXCEPTIONS, 0 missing, 0 different.")
    shot(p, "B05_record_restore_dialog")
    dlg.get_by_role("button", name="Record", exact=True).click(); p.wait_for_timeout(5000)
    text = body(p)
    check("the new record opens, Pending Approval", "Restore Record Details" in text and "Pending Approval" in text, text[:200])
    check("own record: the person is told another person must decide", "another person must decide" in text)
    check("own record: no Approve button", p.get_by_role("button", name="Approve").count() == 0)
    number = next((w for w in text.split() if w.startswith("RSR-")), "")
    open(os.path.join(OUT, "record_number.txt"), "w").write(number)
    shot(p, "B06_record_detail_pending_own", full=True)
    go(p, "/settings/administration/backup/monitoring", 5000)
    text = body(p)
    check("Backup Monitoring Settings opens", "Backup Monitoring Settings" in text and "Allowed Senders" in text, text[:160])
    shot(p, "B07_settings", full=True)
    # Save without a change of reason: open the reason dialog and confirm without a reason
    p.locator("input[type=number]").first.fill("7"); p.wait_for_timeout(300)
    p.get_by_role("button", name="Save Changes").click(); p.wait_for_timeout(1000)
    dlg = p.get_by_role("dialog")
    dlg.get_by_role("button", name="Save", exact=True).click(); p.wait_for_timeout(800)
    check("saving settings without a reason is refused", "Give the reason for the change." in dlg.inner_text())
    shot(p, "B08_settings_reason_required")
    dlg.locator("textarea").first.fill("Phase B test: rehearsal every 7 months, then back to 6.")
    dlg.get_by_role("button", name="Save", exact=True).click(); p.wait_for_timeout(3000)
    check("settings saved", "7" == p.locator("input[type=number]").first.input_value())
    shot(p, "B09_settings_saved")
    p.locator("input[type=number]").first.fill("6")
    p.get_by_role("button", name="Save Changes").click(); p.wait_for_timeout(800)
    dlg = p.get_by_role("dialog")
    dlg.locator("textarea").first.fill("Phase B test: back to 6 months.")
    dlg.get_by_role("button", name="Save", exact=True).click(); p.wait_for_timeout(3000)
    # global search finds a backup report by its number
    p.keyboard.press("Control+k"); p.wait_for_timeout(800)
    p.keyboard.type("BKR-2026-00004", delay=30); p.wait_for_timeout(3500)
    dlg = p.get_by_role("dialog")
    check("global search finds the backup report", dlg.count() and "BKR-2026-00004" in dlg.inner_text(), dlg.inner_text()[:200] if dlg.count() else "")
    shot(p, "B10_global_search_report")
    p.keyboard.press("Escape")
    if before:
        set_lang(p, before)


def approve(p):
    number = open(os.path.join(OUT, "record_number.txt")).read().strip()
    login(p, "quality.lead1")
    before = set_lang(p, "en")
    go(p, f"/backup-restore/restore-records/{number}", 5000)
    text = body(p)
    check("QA lead sees the record with Approve and Reject", p.get_by_role("button", name="Approve").count() == 1 and p.get_by_role("button", name="Reject").count() == 1, text[:160])
    shot(p, "B11_record_detail_qa", full=True)
    p.get_by_role("button", name="Approve").click(); p.wait_for_timeout(2500)
    dlg = p.get_by_role("dialog")
    check("the signature dialog shows the meaning Restore Record Approval", dlg.count() and "Restore Record Approval" in dlg.inner_text(), dlg.inner_text()[:200] if dlg.count() else "")
    dlg.locator("textarea").first.fill("Rehearsal evidence reviewed; the restore works. Approved.")
    dlg.locator("input").filter(has_not=p.locator("[type=password]")).first.fill("quality.lead1")
    dlg.locator("input[type=password]").fill(PW)
    shot(p, "B12_esign_approve")
    dlg.get_by_role("button", name="Sign & Confirm").click(); p.wait_for_timeout(5000)
    text = body(p)
    check("record is Approved with the decision and the signature", "Approved" in text and "Rehearsal evidence reviewed" in text, text[:300])
    check("no Approve button once decided", p.get_by_role("button", name="Approve").count() == 0)
    shot(p, "B13_record_approved", full=True)
    go(p, "/backup-restore/overview", 6000)
    text = body(p)
    check("overview: next rehearsal due counted from the approval", "The next restore rehearsal is due on" in text, text[:300])
    shot(p, "B14_overview_after_approval", full=True)
    go(p, "/backup-restore/restore-records", 5000)
    shot(p, "B15_restore_records_after")
    if before:
        set_lang(p, before)


def vi(p):
    login(p, "admin")
    before = set_lang(p, "vi")
    go(p, "/backup-restore/overview", 6000)
    text = body(p)
    check("Vietnamese overview", "Tổng quan sao lưu" in text, text[:120])
    shot(p, "B16_overview_vi", full=True)
    go(p, "/backup-restore/restore-records", 5000)
    shot(p, "B17_restore_records_vi")
    if before:
        set_lang(p, before)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    page = br.new_page(viewport={"width": 1440, "height": 1450})
    page.on("pageerror", lambda e: errs.append(str(e)))
    {"admin": admin, "approve": approve, "vi": vi}[PART](page)
    check("no page error", not errs, errs[:2])
    br.close()
print(f"\n{sum(res)}/{len(res)} passed")
sys.exit(len(res) - sum(res))
