"""REPORT-PHASE2-2026-12-06: screens, driven in Edge against the isolated stack (Vite :3112 -> backend :5100 -> scratch copy of DEV). One sign-in per run.
Usage: python p2_ui.py admin | qa.   The password of the throwaway accounts is in CLONEPW. Screenshots go to ./screens."""
import json, sys
from ui_lib import *

st = json.load(open("p2_templates.json"))
part = sys.argv[1]
pw, b, p = browser()


def types_screen():
    go(p, "/settings/report-types", 6000)
    shot(p, "01_report_types_vi")
    names = {"BACKUP_REPORTS": "Backup Reports", "RESTORE_RECORDS": "Restore Records", "REVISION_WORKFLOW_STEPS": "Revision Workflow Steps", "DOCUMENT_PERIODIC_REVIEWS": "Periodic Reviews",
             "ONLINE_RECORDS": "Online Records", "EXECUTED_RECORDS": "Executed Records", "CONTROLLED_COPY_RECALLS": "Controlled Copy Recalls", "TRAINING_TEST_RESULTS": "Training Test Results",
             "TRAINING_WORK_SUSPENSIONS": "Work Suspensions", "TRAINING_REQUIREMENTS": "Training Requirements", "TRAINING_IMPACT_ASSESSMENTS": "Impact Assessments",
             "TRAINING_PERSONNEL_REVIEWS": "Personnel Reviews", "SOD_VIOLATIONS": "SoD Violations", "TIME_LIMITED_GRANTS": "Time-Limited Users", "SIGN_IN_SESSIONS": "Sign-in Sessions"}
    search = p.locator("main input:visible").first
    found = 0
    for code, name in names.items():
        search.fill(code); p.wait_for_timeout(2200)
        text = body(p)
        ok = code in text
        found += ok
        if code in ("BACKUP_REPORTS", "SOD_VIOLATIONS", "TRAINING_TEST_RESULTS"): shot(p, f"02_type_{code.lower()}")
        check(f"screen: Report Types lists {code}", ok, text[:200])
    search.fill("")


def run_wizard():
    t = st["SOD_VIOLATIONS"]
    go(p, f"/report/templates/{t}/run", 6000)
    p.get_by_text("Báo cáo đầy đủ (không lọc)").first.click(); p.wait_for_timeout(1200)
    p.locator("main button", has_text="Xem trước báo cáo").first.click(); p.wait_for_timeout(5000)
    shot(p, "03_run_preview_vi")
    p.locator("main button", has_text="Tiếp tục đến Đầu ra").first.click(); p.wait_for_timeout(5000)
    text = body(p)
    check("screen: the run dialog has the Report language field", "ngôn ngữ báo cáo" in text.lower(), text[:300])
    check("screen: the language starts as the language of the screens (Vietnamese)", "Tiếng Việt" in text)
    shot(p, "04_run_output_language_vi")
    # choose English
    p.get_by_label("Ngôn ngữ báo cáo").first.click() if p.get_by_label("Ngôn ngữ báo cáo").count() else p.get_by_text("Tiếng Việt", exact=True).last.click()
    p.wait_for_timeout(800)
    shot(p, "05_run_language_list")
    p.keyboard.press("Escape")


def schedule_screen():
    go(p, "/report/scheduled/new", 5000)
    text = body(p)
    check("screen: the schedule editor has the Report language field", "ngôn ngữ báo cáo" in text.lower(), text[:300])
    shot(p, "06_schedule_editor_vi")


def english_screens():
    set_lang(p, "en")
    t = st["SOD_VIOLATIONS"]
    go(p, f"/report/templates/{t}/run", 6000)
    p.get_by_text("Full report (no filter)").first.click(); p.wait_for_timeout(1200)
    p.locator("main button", has_text="Preview report").first.click(); p.wait_for_timeout(5000)
    p.locator("main button", has_text="Continue to Output").first.click(); p.wait_for_timeout(5000)
    text = body(p)
    check("screen (English): Report language field starts as English", "report language" in text.lower() and "English" in text, text[:300])
    shot(p, "07_run_output_language_en")
    set_lang(p, "vi")


if part == "admin":
    login(p, "admin")
    types_screen()
    run_wizard()
    schedule_screen()
    english_screens()
else:
    login(p, "quality.lead1")
    go(p, "/report/template-revisions/pending-approval", 6000)
    text = body(p)
    check("screen: QA lead sees the GMP template waiting for approval", "P2 GMP sod violations" in text, text[:300])
    shot(p, "08_qa_pending_my_approval")
    go(p, "/report/template-revisions", 5000)
    shot(p, "09_qa_all_revisions")
b.close(); pw.stop()
sys.exit(summary())
