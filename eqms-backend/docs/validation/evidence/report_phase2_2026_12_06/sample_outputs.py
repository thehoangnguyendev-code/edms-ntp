"""Saves what a report made in Vietnamese and in English looks like (pages of the PDF as pictures, the head of the CSV and the information sheet of the XLSX)."""
import json
from p2_api import *
a = Session("admin"); code = json.load(open("p2_gmp.json"))["gmp"]
s, d = a.json("GET", f"/reports/templates/{code}/configuration")
fields = [f["code"] for f in d["fields"] if f.get("defaultSelected") or f.get("required")]
for lang in ("vi", "en"):
    for fmt in ("PDF", "XLSX", "CSV"):
        s, r = run_one(a, code, "SOD_VIOLATIONS", fmt, lang, fields=fields)
        run = wait_run(a, r["id"]); blob = fetch(a, run, fmt)
        if fmt == "PDF":
            doc = fitz.open(stream=blob, filetype="pdf")
            for i in range(min(2, len(doc))): doc[i].get_pixmap(dpi=80).save(f"screens/10_output_{lang}_pdf_page{i+1}.png")
        elif fmt == "XLSX":
            wb = openpyxl.load_workbook(io.BytesIO(blob))
            with open(f"screens/10_output_{lang}_xlsx_info.txt", "w", encoding="utf-8") as f:
                for ws in wb.worksheets[:2]:
                    f.write(f"[{ws.title}]\n")
                    for row in list(ws.iter_rows(values_only=True))[:14]: f.write(" | ".join("" if c is None else str(c)[:110] for c in row) + "\n")
        else:
            with open(f"screens/10_output_{lang}_csv_head.txt", "w", encoding="utf-8") as f: f.write("\n".join(blob.decode("utf-8-sig").splitlines()[:4]))
print("saved")
