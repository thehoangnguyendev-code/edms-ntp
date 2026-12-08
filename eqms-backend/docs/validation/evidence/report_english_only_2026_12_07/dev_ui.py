"""Item 7: a real sign-in on DEV (localhost:3000), one per account, read-only: no template, run, schedule or approval is created. The DEV password comes from DEVPW and is never stored."""
import os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
pw, b, p = browser()
user = sys.argv[1]
login(p, user)
signed_in = "/login" not in p.url
check(f"DEV: {user} signs in", signed_in, body(p)[:400])
if not signed_in:
    shot(p, f"12_dev_{user}_sign_in"); b.close(); pw.stop(); sys.exit(summary())
set_lang(p, "vi")
def see(path, name, wait=6000):
    go(p, path, wait); shot(p, name); return body(p)
if user == "admin":
    t = see("/settings/report-types", "12_dev_report_types")
    check("DEV: Report Types screen lists types", "ONLINE_RECORDS" in t or "Loại" in t, t[:200])
    p.locator("main input:visible").first.fill("SOD_VIOLATIONS"); p.wait_for_timeout(4500); shot(p, "12_dev_report_type_sod")
    check("DEV: the new type SoD Violations is there", "SOD_VIOLATIONS" in body(p), body(p)[:300])
    t = see("/report/templates", "12_dev_report_library")
    check("DEV: Report Library opens", "Báo cáo" in t, t[:200])
    link = p.locator("main table tbody tr").first
    t = see("/report/scheduled/new", "12_dev_schedule_editor")
    check("DEV: schedule editor has no Report language field", "ngôn ngữ báo cáo" not in t.lower(), t[:200])
else:
    t = see("/report/template-revisions/pending-approval", "12_dev_qa_pending")
    check("DEV: QA lead opens Pending My Approval", "duyệt" in t.lower(), t[:200])
b.close(); pw.stop(); sys.exit(summary())
