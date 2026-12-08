"""DEV in Vietnamese (one sign-in, read-only): run details values, Report Type description, the new banner. DEVPW from the environment."""
import json, os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
run = json.load(open("dev_run.json"))["runId"]
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, f"/report/runs/{run}", 8000)
values = p.eval_on_selector_all("main input, main textarea", "els => els.map(e => e.value)")
check("run details: values are Vietnamese", all(w in values for w in ("Theo yêu cầu", "Đã phê duyệt")) and not any(w in values for w in ("On Demand", "Approved", "Applied", "Default")), values)
check("run details: Fields shows column names, not codes", not any("versionNo" in v or "permissionCode" in v or "sodRule" in v for v in values), values)
p.get_by_text("Mặc định", exact=False).count()
p.locator("main textarea").first.scroll_into_view_if_needed()
shot(p, "22_dev_run_detail_vi", True)
go(p, "/report/template-management/new", 8000)
t = body(p)
check("create template: the Report Type description is Vietnamese", "Training records of people" not in t and ":" in t, t[:600])
shot(p, "23_dev_create_template_vi")
tab = p.get_by_role("tab", name="Quyền Truy Cập & Phạm Vi")
if tab.count():
    tab.first.click(); p.wait_for_timeout(3000)
    shot(p, "24_dev_banner_info")
check("create template: access tab opened", tab.count() > 0)
go(p, "/report/properties", 7000)
shot(p, "25_dev_banner_properties", True)
b.close(); pw.stop(); sys.exit(summary())
