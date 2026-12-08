"""Legal Hold Register tab on DEV in Vietnamese (one sign-in, read-only). DEVPW from the environment."""
import os, sys
os.environ.setdefault("CLONEPW", os.environ["DEVPW"])
import ui_lib
ui_lib.B = "http://localhost:3000"
from ui_lib import *
pw, b, p = browser(); login(p, "admin"); set_lang(p, "vi")
go(p, "/report/history/legal-holds", 8000)
t = body(p)
check("DEV: the tab reads 'Danh sách Phong tỏa Pháp lý'", "danh sách phong tỏa pháp lý" in t.lower(), t[:300])
shot(p, "21_dev_legal_hold_tab")
b.close(); pw.stop(); sys.exit(summary())
