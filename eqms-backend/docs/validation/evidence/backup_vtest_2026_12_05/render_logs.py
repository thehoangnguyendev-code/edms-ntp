"""Renders parts of the real log files as images (these are rendered logs, not desktop screenshots)."""
import html, pathlib, re
from playwright.sync_api import sync_playwright
E = pathlib.Path(__file__).parent
def lines(name, pat=None, n=40):
    t = (E / name).read_text(encoding="utf-8", errors="replace").splitlines()
    if pat: t = [l for l in t if re.search(pat, l)]
    return "\n".join(l[:190] for l in t if l.strip() and "Container " not in l)
PAGES = [
 ("L1_backup_jobs", "1. Ba job sao luu", [("1_backup-db.log", r"report |done|base backup|export"), ("1_backup-files.log", r"report |done|copy "), ("1_replicate-nas.log", r"report |rsync")]),
 ("L2_disaster", "2. Du lieu truoc su co, roi su co", [("2_fingerprint_before_disaster.txt", None), ("3_disaster.log", None)]),
 ("L3_rehearsal", "3. Dien tap khoi phuc toi T", [("4_rehearsal.log", r"mode=|checksums|recovery |rows|files:|result|REHEARSAL"), ("4_rehearsal_time.txt", None)]),
 ("L4_production", "4. Khoi phuc that, vong 1", [("5_production.log", r"mode=|checksums|stopping|WAL|volume|replacing|rows|files:|result|DONE"), ("5_production_time.txt", None)]),
 ("L5_round2", "5. Khoi phuc theo thoi diem, vong 2", [("8_round2_disaster.log", None), ("9_production_round2.log", r"mode=|WAL archived|result|DONE"), ("10_round2_after.txt", None)]),
 ("L6_negative", "6. Thu nghiem am tinh", [("11_negative_damaged_backup.log", None), ("12_negative_nas2_damaged.log", r"damaged|report "), ("15_nas2_repaired.log", r"report ")]),
]
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge", headless=True); p = b.new_page(viewport={"width": 1300, "height": 200})
    for out, title, files in PAGES:
        body = "".join(f"<h3>{f}</h3><pre>{html.escape(lines(f, pat))}</pre>" for f, pat in files)
        p.set_content(f"<body style='background:#0f172a;color:#e2e8f0;font-family:Consolas,monospace;padding:18px'><h2>{title}</h2><style>h3{{color:#34d399;font-size:13px}}pre{{white-space:pre-wrap;font-size:12.5px}}</style>{body}</body>")
        p.screenshot(path=str(E / "screens" / (out + ".png")), full_page=True); print(out)
    b.close()
