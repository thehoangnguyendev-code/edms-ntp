"""Item 8 and the SoD label: reads the files themselves. Writes a PDF page of each Backup & Restore report and of the SoD report to ./screens."""
import json, sys
from p2_api import *
admin = Session("admin"); state = load_state(); src = source_info(admin)
for code, want in (("BACKUP_REPORTS", 4), ("RESTORE_RECORDS", 1), ("SOD_VIOLATIONS", 1)):
    s, d = admin.json("GET", f"/reports/templates/{state[code]}/configuration")
    fields = [f["code"] for f in d["fields"] if f.get("defaultSelected") or f.get("required")]
    s, r = run_one(admin, state[code], code, "CSV", fields=fields)
    rows = read_csv(fetch(admin, wait_run(admin, r["id"]), "CSV"))
    check(f"H {code}: the CSV has data rows ({len(rows) - 1})", len(rows) - 1 >= want, rows[:2])
    for line in rows[:5]: print("   ", " | ".join(line)[:200])
    if code == "SOD_VIOLATIONS":
        text = "\n".join(",".join(x) for x in rows)
        check("H a removed permission is marked as removed", "(removed permission)" in text and "approve_request (removed permission)" in text, "")
    s, r = run_one(admin, state[code], code, "PDF", fields=fields)
    doc = fitz.open(stream=fetch(admin, wait_run(admin, r["id"]), "PDF"), filetype="pdf")
    doc[min(1, len(doc) - 1)].get_pixmap(dpi=80).save(f"screens/11_{code.lower()}_pdf.png")
sys.exit(summary())
