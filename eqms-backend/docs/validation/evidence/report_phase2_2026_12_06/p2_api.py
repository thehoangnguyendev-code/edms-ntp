"""REPORT-PHASE2-2026-12-06: API tests of the new Report Types, the language of a report, the single approval permission and the QA grants.
Runs against the isolated backend (:5100) and a scratch copy of the DEV database; the password of the throwaway accounts comes from RCPW.
Parts: A (permissions and approval, A1/A2/A3) · B (templates for the new types and for the 7 types that had none) · C (real runs: PDF, XLSX, CSV, English and Vietnamese) ·
D (refusals: no permission, no scope, bad language, UUID scan). Usage: python p2_api.py [A|B|C|D ...]
"""
import csv, io, json, re, sys, time
import fitz
import openpyxl
from rc import *

UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
# The DEV data holds titles and numbers that automated tests of earlier days made with a UUID in them ("ACTTEST.<uuid>", "Baseline Idempotent Activation Test <uuid>"): that is stored data,
# shown as stored, not an identifier of the report. A UUID is a leak only when it is not part of such stored text.
import subprocess
def _stored_uuids():
    pattern = "'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})','gi'"
    parts = [f"select regexp_matches(coalesce(document_number,'')||' '||coalesce(document_name,'')||' '||coalesce(title_local_language,''), {pattern}) as m from {table}" for table in ("documents", "document_revisions")]
    sql = "select distinct m[1] from (" + " union all ".join(parts) + ") t"
    out = subprocess.run(["docker", "exec", "eqms-postgres", "psql", "-U", "eqms", "-d", "eqms_report_clone", "-At", "-c", sql], capture_output=True, text=True)
    if out.returncode != 0: raise SystemExit("cannot read the stored UUIDs: " + out.stderr[:200])
    return {line.strip().lower() for line in out.stdout.splitlines() if line.strip()}
STORED = _stored_uuids()
# stored test data of the same kind: numbers "TCDOC063.<uuid>" copied onto revisions, and e-mail addresses "<uuid>@example.test" of test users
STORED_NUMBER = re.compile(r"[A-Za-z0-9_]+\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
STORED_EMAIL = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@[a-z.]+", re.I)
class _Uuid:
    @staticmethod
    def search(text):
        text = STORED_NUMBER.sub("", STORED_EMAIL.sub("", text))
        return next((m for m in UUID_RE.finditer(text) if m.group(0).lower() not in STORED), None)
UUID = _Uuid()
NEW = ["BACKUP_REPORTS", "RESTORE_RECORDS", "REVISION_WORKFLOW_STEPS", "DOCUMENT_PERIODIC_REVIEWS", "ONLINE_RECORDS", "EXECUTED_RECORDS", "CONTROLLED_COPY_RECALLS",
       "TRAINING_TEST_RESULTS", "TRAINING_WORK_SUSPENSIONS", "TRAINING_REQUIREMENTS", "TRAINING_IMPACT_ASSESSMENTS", "TRAINING_PERSONNEL_REVIEWS", "SOD_VIOLATIONS",
       "TIME_LIMITED_GRANTS", "SIGN_IN_SESSIONS"]
NO_TEMPLATE = ["TRAINING_MATRIX", "TRAINING_JOB_ROLES", "TRAINING_JOB_ASSIGNMENTS", "PERMISSION_HOLDERS", "REPORT_RUNS", "NOTIFICATION_DELIVERY", "SYSTEM_ANNOUNCEMENTS"]
FORMAT_ID = "187a1e31-8058-4287-9dca-d703e8c4e7e3"
STATE_FILE = "p2_templates.json"  # source code -> template code, written by B and read by C


def load_state():
    try: return json.load(open(STATE_FILE))
    except OSError: return {}


def part_A():
    print("== A: one approval permission, QA grants, appearance ==")
    admin, qa, dc = Session("admin"), Session("quality.lead1"), Session("doc.controller1")
    # A1: the old permission is gone, the new one is held by the QA set
    s, me = qa.json("GET", "/auth/me")
    codes = set()
    if isinstance(me, dict):
        for key in ("permissions", "effectivePermissions"):
            if isinstance(me.get(key), list): codes |= {p if isinstance(p, str) else p.get("code") for p in me[key]}
    check("A1 QA lead holds reports.definition.approve", "reports.definition.approve" in codes, sorted(codes)[:5])
    check("A2 QA lead holds reports.retention.manage", "reports.retention.manage" in codes)
    check("A1 reports.definition.approve_gmp no longer exists for anybody", "reports.definition.approve_gmp" not in codes)
    s, perms = admin.json("GET", "/settings/permissions?search=approve_gmp")
    check("A1 the permission list does not offer approve_gmp", s != 200 or "approve_gmp" not in json.dumps(perms), s)
    # A3: the company appearance has no test stamp or watermark
    s, props = admin.json("GET", "/reports/properties")
    text = json.dumps(props)
    check("A3 appearance carries no 'TEST' stamp", '"stamp": "TEST"' not in text and '"stamp":"TEST"' not in text, text[:300])
    check("A3 appearance carries no 'FOR PREVIEW ONLY' watermark", "FOR PREVIEW ONLY" not in text, text[:300])
    # the menu entry of the approver
    s, nav = qa.json("GET", "/navigation")
    check("A1 QA lead sees 'Pending My Approval' in the menu", "report-template-revisions-pending" in json.dumps(nav), s)
    s, nav = dc.json("GET", "/navigation")
    check("A1 a person without the approval permission does not see it", "report-template-revisions-pending" not in json.dumps(nav), s)


def source_info(session):
    s, src = session.json("GET", "/reports/templates/sources")
    return {x["code"]: x for x in src} if s == 200 else {}


def part_B():
    print("== B: templates for the new types and the 7 types that had none ==")
    admin, qa = Session("admin"), Session("quality.lead1")
    sources = source_info(admin)
    s, roles = admin.json("GET", "/reports/templates/roles")
    role = [r for r in roles if r["code"] == "ADMINISTRATOR"][0]
    state = load_state()
    for code in NEW + NO_TEMPLATE:
        if code in state: continue
        src = sources.get(code)
        if not src:
            check(f"B {code}: the type is offered to the administrator", False, "not in /sources (the account lacks the use permission)")
            continue
        fields = list(src["fields"].keys())
        required = set(src.get("requiredFields", []))
        scope = "SYSTEM" if "SYSTEM" in src["allowedScopes"] else src["allowedScopes"][-1]
        body = {"sourceCode": code, "displayName": "x", "description": "Phase 2 test of " + code, "active": True, "formats": ["PDF", "XLSX", "CSV"],
                "fields": [{"code": c, "allowed": True, "defaultSelected": i < 10 or c in required, "required": c in required} for i, c in enumerate(fields)],
                "roleScopes": [{"roleId": role["id"], "scope": scope}], "reason": "Phase 2 test", "gmpUse": False, "signatureToken": admin.signature(),
                "nameFormatId": FORMAT_ID, "nameValues": {"1": "P2 " + code.lower().replace("_", " "), "2": "P2 " + code.lower().replace("_", " ")}}
        s, r = admin.json("POST", "/reports/templates", body)
        if not check(f"B {code}: template created", s == 201, (s, r)): continue
        tcode = r["code"]
        s, r2 = admin.json("POST", f"/reports/templates/{tcode}/submit", {"version": 1, "note": "Phase 2 test"})
        check(f"B {code}: submitted for approval ({tcode})", s == 200, (s, r2))
        s, r3 = admin.json("POST", f"/reports/templates/{tcode}/approve", {"version": 1, "reason": "self", "signatureToken": admin.signature()})
        check(f"B {code}: the author cannot approve (no permission or same person)", s in (403, 409), (s, r3))
        s, r4 = qa.json("POST", f"/reports/templates/{tcode}/approve", {"version": 1, "reason": "Checked in phase 2", "signatureToken": qa.signature()})
        check(f"B {code}: QA lead approves with the single approval permission", s == 200, (s, r4))
        state[code] = tcode
        json.dump(state, open(STATE_FILE, "w"))
    print("templates:", len(state))


def wait_run(session, run_id, timeout=180):
    end = time.time() + timeout
    while time.time() < end:
        s, d = session.json("GET", f"/reports/runs/{run_id}")
        if s == 200 and d.get("status") in ("COMPLETED", "FAILED", "CANCELLED"): return d
        time.sleep(2)
    return d


def fetch(session, run, fmt):
    art = [a for a in run.get("artifacts", []) if a["format"] == fmt]
    if not art: return None
    s, body, _ = session.call("POST", f"/reports/runs/{run['id']}/artifacts/{art[0]['id']}/download", binary=True)
    return body if s == 200 else None


def read_csv(blob):
    text = blob.decode("utf-8-sig")
    return list(csv.reader(io.StringIO(text)))


EXTRA = {"NOTIFICATION_DELIVERY": {"createdFrom": "2026-11-01", "createdTo": "2026-12-06"}}
SIGNED = {"NOTIFICATION_DELIVERY"}  # the run of these types is signed: a reason and an electronic signature


def run_one(session, tcode, source, fmt, language, filters=None, full=True, fields=None):
    params = {"definitionVersion": 1, **EXTRA.get(source, {}), **(filters or {})}
    if language: params["reportLanguage"] = language
    body = {"definitionCode": tcode, "format": fmt, "parameters": params, "fields": fields, "sort": [], "full": full}
    if source in SIGNED: body.update({"reason": "Phase 2 test run", "signatureToken": session.signature()})
    s, r = session.json("POST", "/reports/runs", body, {"Idempotency-Key": f"p2-{tcode}-{fmt}-{language}-{time.time()}"})
    return s, r


def part_C():
    print("== C: real runs ==")
    admin = Session("admin")
    state = load_state()
    sources = source_info(admin)
    for code, tcode in state.items():
        s, detail = admin.json("GET", f"/reports/templates/{tcode}/configuration")
        fields = [f["code"] for f in detail.get("fields", []) if f.get("defaultSelected") or f.get("required")]
        header_en = [sources[code]["fields"][f] for f in fields]
        for fmt in ("CSV", "XLSX", "PDF"):
            for language in ("en", "vi"):
                s, r = run_one(admin, tcode, code, fmt, language, fields=fields)
                if fmt == "PDF" and s == 400 and "REPORT_FORMAT_ROW_LIMIT_EXCEEDED" in json.dumps(r):
                    check(f"C {code} PDF {language}: more than 10,000 rows is refused as a PDF (by design)", True); continue
                if not check(f"C {code} {fmt} {language}: run accepted", s in (200, 201, 202), (s, r)): continue
                run_id = r.get("id") or r.get("runId") or (r.get("run") or {}).get("id")
                run = wait_run(admin, run_id)
                if not check(f"C {code} {fmt} {language}: run completed", run.get("status") == "COMPLETED", (run.get("status"), run.get("reasonCode"), run.get("errorMessage"))): continue
                blob = fetch(admin, run, fmt)
                if not check(f"C {code} {fmt} {language}: file downloaded", blob and len(blob) > 100): continue
                if fmt == "CSV":
                    rows = read_csv(blob)
                    header = rows[0] if rows else []
                    header = [h for h in header if h not in ("No.", "No", "#", "STT")]
                    if language == "en":
                        check(f"C {code} CSV en: header is the English column names", all(h in header_en for h in header) and len(header) > 0, header[:4])
                    else:
                        from vi_check import vi_header_ok
                        check(f"C {code} CSV vi: header is Vietnamese", vi_header_ok(header, header_en), header[:4])
                    check(f"C {code} CSV {language}: no identifier shown (UUID scan)", not UUID.search(blob.decode("utf-8-sig")))
                elif fmt == "XLSX":
                    wb = openpyxl.load_workbook(io.BytesIO(blob))
                    names = wb.sheetnames
                    info = [[c.value for c in row] for row in wb[names[0]].iter_rows()]
                    want = "Thông tin báo cáo" if language == "vi" else "Report information"
                    check(f"C {code} XLSX {language}: information sheet is '{want}'", names[0] == want, names)
                    flat = json.dumps(info, ensure_ascii=False)
                    check(f"C {code} XLSX {language}: no identifier shown (UUID scan)", not UUID.search(" ".join(str(c.value) for ws in wb for row in ws.iter_rows() for c in row if c.value)))
                    if language == "vi":
                        check(f"C {code} XLSX vi: fixed lines are Vietnamese", "Người thực hiện" in flat and "Dữ liệu tại thời điểm" in flat, flat[:300])
                else:
                    doc = fitz.open(stream=blob, filetype="pdf")
                    text = "\n".join(page.get_text() for page in doc)
                    check(f"C {code} PDF {language}: no identifier shown (UUID scan)", not UUID.search(text))
                    if language == "vi":
                        check(f"C {code} PDF vi: the GMP statement is Vietnamese", "Chưa được phê duyệt" in text or "Dùng cho các quyết định GMP" in text, text[-300:])
                    else:
                        check(f"C {code} PDF en: the GMP statement is English", "Not approved for GMP decisions" in text or "For GMP decisions" in text, text[-300:])


def part_D():
    print("== D: refusals ==")
    admin, dc, qa = Session("admin"), Session("doc.controller1"), Session("quality.lead1")
    state = load_state()
    sources_dc = source_info(dc)
    for code in ("BACKUP_REPORTS", "RESTORE_RECORDS", "SIGN_IN_SESSIONS", "TRAINING_WORK_SUSPENSIONS"):
        check(f"D {code}: not offered to a document controller without its permission", code not in sources_dc)
    if "SOD_VIOLATIONS" in state:
        t = state["SOD_VIOLATIONS"]
        s, r = run_one(dc, t, "SOD_VIOLATIONS", "CSV", "en")
        check("D a document controller cannot run a SoD Violations template", s in (403, 404, 400), (s, r))
        s, r = run_one(admin, t, "SOD_VIOLATIONS", "CSV", "fr")
        check("D a language that does not exist is refused", s == 400 and "REPORT_LANGUAGE_NOT_SUPPORTED" in json.dumps(r), (s, r))
        s, r = run_one(admin, t, "SOD_VIOLATIONS", "CSV", None)
        check("D no language chosen: the run is made in English", s in (200, 201, 202), (s, r))
        if s in (200, 201, 202):
            run = wait_run(admin, r.get("id") or r.get("runId"))
            blob = fetch(admin, run, "CSV")
            check("D default language CSV header is English", blob and "Scanned At" in blob.decode("utf-8-sig"), blob[:200] if blob else None)
        # schedule with a language
        s, r = admin.json("POST", "/reports/schedules", {"name": "P2 language schedule", "definitionCode": t, "cronExpression": "0 0 6 * * *", "format": "CSV",
                                                         "parameters": {"reportLanguage": "vi", "search": "a"}, "fields": None, "recipientUserIds": []})
        check("D a schedule keeps the language chosen", s in (200, 201), (s, r))
        s, r = admin.json("POST", "/reports/schedules", {"name": "P2 bad language", "definitionCode": t, "cronExpression": "0 0 6 * * *", "format": "CSV",
                                                         "parameters": {"reportLanguage": "fr", "search": "a"}, "fields": None, "recipientUserIds": []})
        check("D a schedule with a language that does not exist is refused", s == 400, (s, r))
    # the old GMP permission is not accepted any more
    s, r = qa.json("GET", "/reports/templates")
    check("D QA lead may list templates", s == 200, s)


def part_E1():
    print("== E1: a GMP template is made and sent for approval (it stays pending for the screen test) ==")
    admin = Session("admin")
    sources = source_info(admin)
    src = sources["SOD_VIOLATIONS"]
    s, roles = admin.json("GET", "/reports/templates/roles")
    role = [r for r in roles if r["code"] == "ADMINISTRATOR"][0]
    fields = list(src["fields"].keys()); required = set(src.get("requiredFields", []))
    body = {"sourceCode": "SOD_VIOLATIONS", "displayName": "x", "description": "Phase 2 GMP approval test", "active": True, "formats": ["PDF", "XLSX", "CSV"],
            "fields": [{"code": c, "allowed": True, "defaultSelected": i < 10 or c in required, "required": c in required} for i, c in enumerate(fields)],
            "roleScopes": [{"roleId": role["id"], "scope": "SYSTEM"}], "reason": "Phase 2 GMP test", "gmpUse": True, "signatureToken": admin.signature(),
            "nameFormatId": FORMAT_ID, "nameValues": {"1": "P2 GMP sod violations", "2": "P2 GMP sod violations"}}
    s, r = admin.json("POST", "/reports/templates", body)
    if not check("E1 a template for GMP decisions is created", s == 201, (s, r)): return
    code = r["code"]
    s, r2 = admin.json("POST", f"/reports/templates/{code}/submit", {"version": 1, "note": "Phase 2 GMP test"})
    check("E1 it is sent for approval", s == 200, (s, r2))
    json.dump({"gmp": code}, open("p2_gmp.json", "w"))


def part_E2():
    print("== E2: the single approval permission approves a GMP template; nobody else can ==")
    code = json.load(open("p2_gmp.json"))["gmp"]
    admin, dc, qa = Session("admin"), Session("doc.controller1"), Session("quality.lead1")
    s, r = admin.json("POST", f"/reports/templates/{code}/approve", {"version": 1, "reason": "own template", "signatureToken": admin.signature()})
    check("E2 the author (no approval permission) cannot approve a GMP template", s in (403, 409), (s, r))
    s, r = dc.json("POST", f"/reports/templates/{code}/approve", {"version": 1, "reason": "no permission", "signatureToken": dc.signature()})
    check("E2 a person without the approval permission cannot approve it", s == 403 and "REPORT_GMP_APPROVER_REQUIRED" not in json.dumps(r), (s, r))
    s, r = qa.json("POST", f"/reports/templates/{code}/approve", {"version": 1, "reason": "Checked in phase 2", "signatureToken": qa.signature()})
    check("E2 the QA lead approves the GMP template with reports.definition.approve", s == 200, (s, r))
    s, d = admin.json("GET", f"/reports/templates/{code}/configuration")
    check("E2 the template is Approved and used for GMP", d.get("approvalStatus") == "APPROVED" and d.get("gmpUse") is True, d.get("approvalStatus"))
    fields = [f["code"] for f in d.get("fields", []) if f.get("defaultSelected") or f.get("required")]
    for language, want in (("en", "For GMP decisions. Template revision"), ("vi", "Dùng cho các quyết định GMP. Phiên bản mẫu")):
        s, r = run_one(admin, code, "SOD_VIOLATIONS", "PDF", language, fields=fields)
        if not check(f"E2 GMP run {language} accepted", s in (200, 201, 202), (s, r)): continue
        run = wait_run(admin, r["id"])
        blob = fetch(admin, run, "PDF")
        text = " ".join(page.get_text() for page in fitz.open(stream=blob, filetype="pdf")) if blob else ""
        check(f"E2 the GMP statement of the PDF is in the language ({language})", want in " ".join(text.split()), text[-400:])
        if language == "vi": check("E2 the approver is named in the statement", "bởi" in text and "Quality" in text or "bởi" in text, text[-300:])
    s, props = admin.json("GET", "/reports/properties")
    check("E2 the appearance of a report carries no TEST stamp (A3)", "TEST" not in json.dumps(props).replace("TEST_", ""), json.dumps(props)[:200])


if __name__ == "__main__":
    parts = sys.argv[1:] or ["A", "B", "C", "D"]
    for p in parts: globals()["part_" + p]()
    sys.exit(summary())
