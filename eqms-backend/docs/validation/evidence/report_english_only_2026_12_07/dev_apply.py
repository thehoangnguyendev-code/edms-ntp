"""Owner's choices applied on DEV through the API (audited as on the screens): Q3-A the "Standard" appearance becomes the active one; Q1-B a template for each Report Type that had none,
made by admin and approved by quality.lead1, NOT for GMP decisions. The DEV password comes from RCPW and is never stored. Safe to run again: what exists is left alone."""
import json, sys, time
import rc
from rc import check, summary, Session, raw

FORMAT_ID = "187a1e31-8058-4287-9dca-d703e8c4e7e3"
TYPES = ["BACKUP_REPORTS", "RESTORE_RECORDS", "REVISION_WORKFLOW_STEPS", "DOCUMENT_PERIODIC_REVIEWS", "ONLINE_RECORDS", "EXECUTED_RECORDS", "CONTROLLED_COPY_RECALLS",
         "TRAINING_TEST_RESULTS", "TRAINING_WORK_SUSPENSIONS", "TRAINING_REQUIREMENTS", "TRAINING_IMPACT_ASSESSMENTS", "TRAINING_PERSONNEL_REVIEWS", "SOD_VIOLATIONS",
         "TIME_LIMITED_GRANTS", "SIGN_IN_SESSIONS", "TRAINING_MATRIX", "TRAINING_JOB_ROLES", "TRAINING_JOB_ASSIGNMENTS", "PERMISSION_HOLDERS", "REPORT_RUNS", "NOTIFICATION_DELIVERY",
         "SYSTEM_ANNOUNCEMENTS"]

def signed(session):
    for _ in range(6):
        s, body, headers = raw("POST", "/auth/verify-signature", {"username": session.username, "password": rc.PW}, {"Authorization": "Bearer " + session.token})
        if s == 200: return json.loads(body)["signatureToken"]
        if s != 429: raise SystemExit(f"signature of {session.username} refused: {s} {body[:200]}")
        wait = int(headers.get("Retry-After", "60")); print(f"INFO signature rate limit: waiting {wait}s", flush=True); time.sleep(wait + 1)
    raise SystemExit("signature rate limit did not clear")

admin = Session("admin")
s, listed = admin.json("GET", "/reports/appearances?limit=50")
items = listed.get("data") or listed.get("items") or []
standard = [x for x in items if x["name"] == "Standard"]
check("Q3 the Standard appearance is found", len(standard) == 1, (s, [x["name"] for x in items]))
if standard and standard[0]["status"] != "ACTIVE":
    s, r = admin.json("POST", f"/reports/appearances/{standard[0]['id']}/activate")
    check("Q3 Standard is activated by admin", s == 200, (s, r))
s, props = admin.json("GET", "/reports/properties")
check("Q3 the company appearance carries no review stamp or watermark", "QA REVIEW COPY" not in json.dumps(props) and "FOR REVIEW" not in json.dumps(props), json.dumps(props)[:300])

qa = Session("quality.lead1")
s, src = admin.json("GET", "/reports/templates/sources")
sources = {x["code"]: x for x in src}
s, roles = admin.json("GET", "/reports/templates/roles")
role = [r for r in roles if r["code"] == "ADMINISTRATOR"][0]
s, existing = admin.json("GET", "/reports/templates?limit=200")
have = {x.get("sourceCode") for x in (existing if isinstance(existing, list) else existing.get("data", []))}
made = {}
for code in TYPES:
    if code in have:
        print(f"INFO {code}: a template already exists, left alone"); continue
    source = sources.get(code)
    if not source:
        print(f"SKIPPED {code}: the account 'admin' has no permission to use this Report Type"); continue
    fields = list(source["fields"].keys()); required = set(source.get("requiredFields", []))
    scope = "SYSTEM" if "SYSTEM" in source["allowedScopes"] else source["allowedScopes"][-1]
    name = source.get("name") or code.replace("_", " ").title()
    body = {"sourceCode": code, "displayName": "x", "description": f"DEV test template of {name}. Not for GMP decisions.", "active": True, "formats": ["PDF", "XLSX", "CSV"],
            "fields": [{"code": c, "allowed": True, "defaultSelected": i < 10 or c in required, "required": c in required} for i, c in enumerate(fields)],
            "roleScopes": [{"roleId": role["id"], "scope": scope}], "reason": "DEV test template (owner choice Q1-B, 07/12/2026)", "gmpUse": False, "signatureToken": signed(admin),
            "nameFormatId": FORMAT_ID, "nameValues": {"1": name, "2": name}}
    s, r = admin.json("POST", "/reports/templates", body)
    if not check(f"Q1 {code}: template created", s == 201, (s, r)): continue
    t = r["code"]
    s, r = admin.json("POST", f"/reports/templates/{t}/submit", {"version": 1, "note": "DEV test template"})
    check(f"Q1 {code}: sent for approval", s == 200, (s, r))
    s, r = qa.json("POST", f"/reports/templates/{t}/approve", {"version": 1, "reason": "DEV test template, not for GMP decisions", "signatureToken": signed(qa)})
    if check(f"Q1 {code}: approved by quality.lead1 ({t})", s == 200, (s, r)): made[code] = t
print("MADE", len(made), json.dumps(made))
sys.exit(summary())
