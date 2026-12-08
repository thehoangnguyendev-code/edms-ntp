"""DEV in Vietnamese (one sign-in, read-only): Report Type names, and converted banners on two screens. DEVPW from the environment."""
import json, os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
run = json.load(open("dev_run.json"))["runId"]
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, "/report/templates", 8000)
t = body(p)
check("library: Report Type names are Vietnamese", "Danh mục tài liệu" in t and "Document Register" not in t, t[-600:])
shot(p, "26_dev_library_type_names")
go(p, "/report/template-management/new", 8000)
t = body(p)
check("create template: Report Type name and description are Vietnamese", "Tài liệu được kiểm soát" in t and "Danh mục tài liệu" in t, t[:600])
shot(p, "23_dev_create_template_vi")
go(p, f"/report/runs/{run}", 7000)
p.get_by_role("tab", name="Tệp Báo Cáo").first.click(); p.wait_for_timeout(2000)
shot(p, "27_dev_banner_run_files")
b.close(); pw.stop(); sys.exit(summary())
