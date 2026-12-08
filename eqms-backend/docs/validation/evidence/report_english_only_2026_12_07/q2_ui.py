"""Q2-B on the screen: the run of a split report offers the ZIP, and its preview says to download it."""
import json, sys
from ui_lib import *
run = json.load(open("q2_run.json"))
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, "/report/runs/" + run["runId"], 8000)
t = body(p)
check("screen: the run detail opens", "Tệp báo cáo".lower() in t.lower(), t[:300] + " | " + p.url)
p.locator("main").get_by_text("Tệp báo cáo").first.click(); p.wait_for_timeout(2500)
t = body(p)
check("screen: the file listed is the ZIP", run["file"] in t, t[:600])
shot(p, "15_run_files_zip")
p.locator("main table tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
p.get_by_text("Xem trước", exact=True).last.click(); p.wait_for_timeout(8000)
full = p.locator("body").inner_text()
check("screen: the preview says to download the ZIP", "chia thành nhiều tệp PDF" in full, full[-400:])
shot(p, "16_preview_says_download_zip")
b.close(); pw.stop(); sys.exit(summary())
