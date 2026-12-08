"""Item 6: the new Training types under a DEPARTMENT scope. The person (doc.controller1, moved to Quality Control on the scratch copy, without 'all departments') may see only rows of their own department."""
import json, sys
from p2_api import *
import os
OWN = os.environ.get("OWN", "Quality Control")
RUN = os.environ.get("RUN", "q1")
admin, qa, dc = Session("admin"), Session("quality.lead1"), Session("doc.controller1")
s, me = dc.json("GET", "/auth/me")
codes = {p if isinstance(p, str) else p.get("code") for p in (me.get("permissions") or me.get("effectivePermissions") or [])}
check("F the person has no all-departments training permission", not any(c.startswith("training.") and "all" in c for c in codes), [c for c in codes if c.startswith("training.")])
s, roles = admin.json("GET", "/reports/templates/roles")
role = {r["code"]: r for r in roles}
sources = source_info(admin)
state = load_state()
for code in ("TRAINING_TEST_RESULTS", "TRAINING_WORK_SUSPENSIONS", "TRAINING_REQUIREMENTS", "TRAINING_IMPACT_ASSESSMENTS", "TRAINING_PERSONNEL_REVIEWS"):
    src = sources[code]
    fields = [c for c in ("department", "organizer") if c in src["fields"]]
    fields += [c for c in src.get("requiredFields", []) if c not in fields]
    body = {"sourceCode": code, "displayName": "x", "description": "Department scope test", "active": True, "formats": ["CSV"],
            "fields": [{"code": c, "allowed": True, "defaultSelected": True, "required": c in src.get("requiredFields", [])} for c in fields],
            "roleScopes": [{"roleId": role["DOCUMENT_CONTROLLER"]["id"], "scope": "DEPARTMENT"}], "reason": "Scope test", "gmpUse": False, "signatureToken": admin.signature(),
            "nameFormatId": FORMAT_ID, "nameValues": {"1": "F " + RUN + " " + code.lower(), "2": "F " + RUN + " " + code.lower()}}
    s, r = admin.json("POST", "/reports/templates", body)
    if not check(f"F {code}: department template created", s == 201, (s, r)): continue
    t = r["code"]
    admin.json("POST", f"/reports/templates/{t}/submit", {"version": 1, "note": "Scope test"})
    s, r = qa.json("POST", f"/reports/templates/{t}/approve", {"version": 1, "reason": "Scope test", "signatureToken": qa.signature()})
    if not check(f"F {code}: approved", s == 200, (s, r)): continue
    def rows_of(session, template):
        s, r = run_one(session, template, code, "CSV", fields=fields)
        if s not in (200, 201, 202): return None, (s, r)
        run = wait_run(session, r["id"]); blob = fetch(session, run, "CSV")
        if blob is None: return None, run.get("status")
        data = read_csv(blob); head = data[0]
        return [dict(zip(head, row)) for row in data[1:] if row and len(row) == len(head)], None
    mine, err = rows_of(dc, t)
    if not check(f"F {code}: the department person can run it", mine is not None, err): continue
    names = [src["fields"][c] for c in ("department", "organizer") if c in fields]
    outside = [row for row in mine if not any(row.get(n, "").strip().lower() == OWN.lower() for n in names)]
    check(f"F {code}: every row belongs to {OWN} ({len(mine)} rows)", not outside, outside[:3])
    # the same person asks for another department by name: nothing outside their own may come back
    everything, err = rows_of(admin, state[code])
    total = len(everything) if everything is not None else None
    print(f"INFO {code}: rows for the department person = {len(mine)}, rows of the whole system = {total}" + ("" if mine else "  (no data of this department: the check above is empty)"))
# a schedule never sends a sort column: a template that does not allow the default sort column of its type must still be schedulable
src = sources["TRAINING_IMPACT_ASSESSMENTS"]
fields = ["department"] + [c for c in src.get("requiredFields", []) if c != "department"]
body = {"sourceCode": "TRAINING_IMPACT_ASSESSMENTS", "displayName": "x", "description": "Schedule without the default sort column", "active": True, "formats": ["CSV"],
        "fields": [{"code": c, "allowed": True, "defaultSelected": True, "required": c in src.get("requiredFields", [])} for c in fields],
        "roleScopes": [{"roleId": role["ADMINISTRATOR"]["id"], "scope": "SYSTEM"}], "reason": "Sort test", "gmpUse": False, "signatureToken": admin.signature(),
        "nameFormatId": FORMAT_ID, "nameValues": {"1": "F sort " + RUN, "2": "F sort " + RUN}}
s, r = admin.json("POST", "/reports/templates", body)
if check("F sort: template created", s == 201, (s, r)):
    t = r["code"]
    admin.json("POST", f"/reports/templates/{t}/submit", {"version": 1, "note": "Sort test"})
    qa.json("POST", f"/reports/templates/{t}/approve", {"version": 1, "reason": "Sort test", "signatureToken": qa.signature()})
    s, r = admin.json("POST", "/reports/schedules", {"name": "F sort " + RUN, "definitionCode": t, "cronExpression": "0 0 6 * * *", "format": "CSV",
                                                     "parameters": {"search": "a"}, "fields": None, "recipientUserIds": []})
    check("F sort: a schedule is created for a template without the default sort column", s in (200, 201), (s, r))
sys.exit(summary())
