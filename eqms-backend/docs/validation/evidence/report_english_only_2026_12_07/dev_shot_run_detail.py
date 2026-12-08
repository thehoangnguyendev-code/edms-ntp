"""Report Run Details on DEV: the header has Back and no Refresh (one sign-in, read-only). DEVPW from the environment."""
import json, os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
run = json.load(open("dev_run.json"))["runId"]
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, f"/report/runs/{run}", 8000)
refresh = p.locator("main").get_by_role("button", name="Làm mới", exact=True)
back = p.locator("main").get_by_role("button", name="Quay lại", exact=True)
check("DEV Report Run Details: one Refresh button only (the one under the card), Back stays", refresh.count() == 1 and back.count() == 1, (refresh.count(), back.count(), body(p)[:200]))
shot(p, "20_dev_run_detail_header")
b.close(); pw.stop(); sys.exit(summary())
