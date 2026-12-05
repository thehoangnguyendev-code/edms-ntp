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


import subprocess


def switch(on):
    subprocess.run(["docker", "exec", "eqms-postgres", "psql", "-U", "eqms", "-d", "eqms_backup_clone", "-qc",
                    "update system_configurations set general_config = jsonb_set(general_config::jsonb, '{maintenanceMode}', '%s')" % ("true" if on else "false")], check=True)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    p = ctx.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
    anon = br.new_context(viewport={"width": 1440, "height": 900}).new_page(); anon.on("pageerror", lambda e: errs.append(str(e)))
    try:
        login(p, "admin"); set_lang(p, "en")
        go(p, "/report/runs/293e45ef-7ea9-424d-b927-24158b6ebb93", 6000); shot(p, "16_old_runs_report_history_detail")
        t = body(p); check("a past run of the removed Report Type still opens", "/runs/" in p.url or "RPT.0035" in t, p.url + " " + t[:400]); check("it names its template RPT.0035", "RPT.0035" in t or "Backup and Restore Runs" in t, t[:400])
        go(p, "/report/runs/1119095b-3a6e-4675-8bec-91d9a610f391", 6000); shot(p, "17_activity_report_run_detail")
        t = body(p); check("a past run of the kept activity report opens", "RPT.0025" in t or "Backup and Restore Activity" in t, p.url + " " + t[:300])
        switch(True)
        anon.goto(B + "/maintenance", wait_until="domcontentloaded"); anon.wait_for_timeout(22000)
        shot(anon, "18_maintenance_mode_on")
        check("maintenance page stays while Maintenance Mode is on", "/maintenance" in anon.url and "maintenance" in anon.locator("body").inner_text().lower(), anon.url)
        switch(False)
        anon.wait_for_timeout(22000)
        shot(anon, "19_maintenance_mode_off")
        check("maintenance page returns to sign-in by itself once the mode is off", "/maintenance" not in anon.url, anon.url)
    finally:
        switch(False)
        check("no page errors", not errs, errs[:3])
        br.close()
print(f"{sum(res)}/{len(res)}")
