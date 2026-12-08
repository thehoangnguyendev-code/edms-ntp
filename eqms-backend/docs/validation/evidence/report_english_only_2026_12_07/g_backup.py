"""Item 8: gives the two Backup & Restore types real rows on the scratch copy, through the real intake address (allowed sender + report key), a restore record and its signed approval."""
import datetime as dt, json, sys
from rc import *

admin, qa = Session("admin"), Session("quality.lead1")
s, cur = admin.json("GET", "/backup-monitoring/settings")
check("G admin reads the monitoring settings", s == 200, (s, cur))
keys = ("rehearsalIntervalMonths", "nightlyDeadline", "walMaxAgeMinutes", "replicationMaxAgeHours", "nasWarningPercent", "nasCriticalPercent")
body = {k: cur[k] for k in keys}
body.update({"allowedSources": ["127.0.0.1", "::1", "0:0:0:0:0:0:0:1"], "version": cur["version"], "reason": "Report test on the scratch copy"})
s, cur = admin.json("PUT", "/backup-monitoring/settings", body)
check("G the sender address is allowed", s == 200, (s, cur))
s, key = admin.json("POST", "/backup-monitoring/settings/report-key", {"version": cur["version"], "reason": "Report test on the scratch copy"})
check("G a report key is made", s == 200 and key.get("key"), s)
now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
def at(hours): return (now - dt.timedelta(hours=hours)).isoformat().replace("+00:00", "Z")
numbers = {}
for kind, status, hours, extra in (("DB", "SUCCESS", 30, {"sizeBytes": 5_368_709_120, "fileCount": 1}), ("FILES", "FAILED", 20, {"message": "NAS1 not reachable"}),
                                   ("REPLICATE", "WARNING", 10, {"nasFreeBytes": 10**11, "nasTotalBytes": 10**12}),
                                   ("RESTORE", "PASSED", 5, {"details": {"mode": "rehearsal", "database": "eqms_rehearsal", "referenced": 120, "missing": 0, "contentChecked": 120, "differs": 0}})):
    payload = {"reportId": f"{now:%Y%m%d-%H%M%S}-{kind}-srv1", "kind": kind, "status": status, "startedAt": at(hours), "finishedAt": at(hours - 1), "host": "srv1", **extra}
    s, text, _ = raw("POST", "/integrations/backup-reports", payload, {"X-Backup-Report-Token": key["key"]})
    check(f"G intake accepts the {kind} report", s == 201, (s, text))
    if s == 201: numbers[kind] = json.loads(text)["reportNumber"]
s, text, _ = raw("POST", "/integrations/backup-reports", payload, {"X-Backup-Report-Token": "wrong"})
check("G a wrong report key is refused", s == 401, (s, text))
s, rec = admin.json("POST", "/backup-monitoring/restore-records", {"reportNumber": numbers["RESTORE"], "reason": "Quarterly rehearsal", "notes": "Report test"})
check("G a restore record is made", s == 200, (s, rec))
s, r = admin.json("POST", f"/backup-monitoring/restore-records/{rec['recordNumber']}/decision", {"decision": "APPROVED", "version": rec["version"], "signatureToken": admin.signature()})
check("G the person who recorded cannot approve it", s == 403, (s, r))
s, r = qa.json("POST", f"/backup-monitoring/restore-records/{rec['recordNumber']}/decision", {"decision": "APPROVED", "comment": "Checked", "version": rec["version"], "signatureToken": qa.signature()})
check("G the QA lead approves the restore record with a signature", s == 200, (s, r))
sys.exit(summary())
