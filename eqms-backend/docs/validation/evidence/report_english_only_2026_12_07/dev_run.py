"""Real CSV run on DEV of each template made by dev_apply.py (admin), and one PDF to look at. The DEV password comes from RCPW."""
import csv, io, json, re, sys, time
from rc import *
made = json.loads(re.search(r"MADE \d+ (\{.*\})", open("DEV_apply_Q1_Q3.log", encoding="utf-8").read()).group(1))
a = Session("admin")
def run(code, t, fmt):
    s, d = a.json("GET", f"/reports/templates/{t}/configuration")
    fields = [f["code"] for f in d["fields"] if f.get("defaultSelected") or f.get("required")]
    body = {"definitionCode": t, "format": fmt, "parameters": {"definitionVersion": d.get("definitionVersion", 1)}, "fields": fields, "sort": [], "full": True}
    if code == "NOTIFICATION_DELIVERY":
        body["parameters"].update({"createdFrom": "2026-11-07", "createdTo": "2026-12-07"})
        s2, text, _ = raw("POST", "/auth/verify-signature", {"username": "admin", "password": PW}, {"Authorization": "Bearer " + a.token})
        body.update({"reason": "DEV test run", "signatureToken": json.loads(text)["signatureToken"]})
    s, r = a.json("POST", "/reports/runs", body, {"Idempotency-Key": f"dev-{t}-{fmt}-{time.time()}"})
    if s not in (200, 201, 202): return None, (s, r)
    end = time.time() + 300
    while time.time() < end:
        s, d = a.json("GET", f"/reports/runs/{r['id']}")
        if d.get("status") in ("COMPLETED", "FAILED", "CANCELLED"): break
        time.sleep(2)
    if d.get("status") != "COMPLETED": return None, (d.get("status"), d.get("reasonCode"), d.get("errorMessage"))
    art = d["artifacts"][0]
    s, blob, _ = a.call("POST", f"/reports/runs/{d['id']}/artifacts/{art['id']}/download", binary=True)
    return (blob, d, art), None
for code, t in made.items():
    got, err = run(code, t, "CSV")
    if check(f"DEV {t} {code}: CSV run completes and downloads", got is not None, err):
        print(f"INFO {code}: {len(list(csv.reader(io.StringIO(got[0].decode('utf-8-sig'))))) - 1} rows")
got, err = run("SOD_VIOLATIONS", made["SOD_VIOLATIONS"], "PDF")
if check("DEV SoD Violations PDF", got is not None, err):
    import fitz
    doc = fitz.open(stream=got[0], filetype="pdf")
    text = " ".join(p.get_text() for p in doc)
    check("DEV PDF carries no review stamp or watermark", "FOR REVIEW" not in text and "QA REVIEW COPY" not in text, text[:200])
    doc[min(1, len(doc) - 1)].get_pixmap(dpi=80).save("screens/17_dev_pdf_standard_appearance.png")
    json.dump({"runId": got[1]["id"]}, open("dev_run.json", "w"))
sys.exit(summary())
