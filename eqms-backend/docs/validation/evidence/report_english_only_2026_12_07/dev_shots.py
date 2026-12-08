"""Screenshots on DEV after Q1 and Q3 (one sign-in, read-only). DEVPW from the environment."""
import json, os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, "/report/templates", 7000)
size = p.locator("main").get_by_text("10", exact=True)
search = p.locator("main input:visible").first
search.fill("Training"); p.wait_for_timeout(4500)
t = body(p)
check("DEV: the new Training templates are in the Report Library", "RPT.005" in t, t[-400:])
shot(p, "18_dev_library_new_templates", True)
go(p, "/report/history", 7000)
t = body(p)
check("DEV: the runs are listed in Report Run History", "RUN-" in t, t[:300])
shot(p, "19_dev_run_history")
b.close(); pw.stop(); sys.exit(summary())
