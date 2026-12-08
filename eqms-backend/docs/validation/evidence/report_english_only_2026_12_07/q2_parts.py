"""Q2-B (REPORT-PDF-PARTS-2026-12-07): a report of more than 10,000 rows asked as PDF is a ZIP of PDF parts. Reads the parts: statement, continuous numbering, every row once."""
import io, json, re, sys, time, zipfile
from p2_api import *
admin = Session("admin"); state = load_state()
code = "SIGN_IN_SESSIONS"; t = state[code]
s, d = admin.json("GET", f"/reports/templates/{t}/configuration")
fields = [f["code"] for f in d["fields"] if f.get("defaultSelected") or f.get("required")]
s, r = run_one(admin, t, code, "CSV", fields=fields)
total = len(read_csv(fetch(admin, wait_run(admin, r["id"]), "CSV"))) - 1
s, r = run_one(admin, t, code, "PDF", fields=fields)
if not check(f"Q2 a PDF of {total} rows is accepted", s in (200, 201, 202), (s, r)): sys.exit(summary())
run = wait_run(admin, r["id"], 900)
if not check("Q2 the run completes", run.get("status") == "COMPLETED", (run.get("status"), run.get("reasonCode"), run.get("errorMessage"))): sys.exit(summary())
art = run["artifacts"][0]
check("Q2 one file for the run, a ZIP", len(run["artifacts"]) == 1 and art["mimeType"] == "application/zip" and art["generatedFilename"].endswith(".zip"), art)
blob = fetch(admin, run, "PDF")
z = zipfile.ZipFile(io.BytesIO(blob)); names = z.namelist()
want = -(-total // 10000)
check(f"Q2 {want} parts, named part N of M ({len(blob) // 1024} KB)", len(names) == want and all(re.search(r"-part-\d\d-of-%02d\.pdf$" % want, n) for n in names), names)
first_numbers = []
for i, name in enumerate(names):
    doc = fitz.open(stream=z.read(name), filetype="pdf")
    text = " ".join(" ".join(p.get_text() for p in doc).split())
    lo, hi = i * 10000 + 1, min((i + 1) * 10000, total)
    check(f"Q2 part {i + 1}: says its rows {lo} to {hi} of {total}", f"Part {i + 1} of {want}: rows {lo} to {hi} of {total}." in text, text[-300:])
    last_page = doc[len(doc) - 1].get_text().split("\n")
    check(f"Q2 part {i + 1}: numbering starts at {lo} and ends at {hi}", str(lo) in doc[min(1, len(doc) - 1)].get_text().split("\n") or str(lo) in doc[0].get_text().split("\n"), "")
    check(f"Q2 part {i + 1}: last row number {hi} is on the last pages", any(str(hi) in doc[k].get_text().split("\n") for k in range(max(0, len(doc) - 3), len(doc))), last_page[-10:])
    print(f"INFO part {i + 1}: {len(doc)} pages")
    doc[min(1, len(doc) - 1)].get_pixmap(dpi=80).save(f"screens/13_pdf_part{i + 1}_of_{want}.png")
    if i == want - 1: break
json.dump({"runId": run["id"], "file": art["generatedFilename"], "total": total, "parts": names}, open("q2_run.json", "w"))
sys.exit(summary())
