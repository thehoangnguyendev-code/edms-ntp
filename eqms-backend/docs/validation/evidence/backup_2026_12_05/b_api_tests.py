"""Phase B API tests of backup monitoring (DEC-BACKUP-2026-12-04-01), run against the isolated backend (:5100) on the scratch
clone eqms_backup_clone, never the DEV database. The throwaway clone password comes from the environment variable CLONEPW.
Usage: python b_api_tests.py <part>   part = settings | intake | records | access
Every case prints PASS/FAIL with the expected and the actual answer; the exit code is the number of failures."""
import json, os, sys, urllib.request, urllib.error, http.cookiejar, datetime, uuid

BASE = os.environ.get('BASE', 'http://localhost:5100/api')
FAILS = 0


class Client:
    def __init__(self, username):
        self.username = username
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.token = None
        code, r = self.call('POST', '/auth/login', {'username': username, 'password': os.environ['CLONEPW']})
        assert code == 200, f'login {username} -> {code} {r}'
        self.token = r.get('accessToken') or (r.get('tokens') or {}).get('accessToken')

    def call(self, method, path, body=None, headers=None):
        data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
        req = urllib.request.Request(BASE + path, data=data, method=method)
        req.add_header('Content-Type', 'application/json')
        if self.token:
            req.add_header('Authorization', 'Bearer ' + self.token)
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with self.opener.open(req) as resp:
                payload = resp.read()
                return resp.status, (json.loads(payload) if payload else {})
        except urllib.error.HTTPError as e:
            payload = e.read()
            try:
                return e.code, json.loads(payload)
            except Exception:
                return e.code, payload[:300].decode(errors='replace')

    def sign(self):
        code, r = self.call('POST', '/auth/verify-signature', {'username': self.username, 'password': os.environ['CLONEPW']})
        assert code == 200, f'verify-signature -> {code} {r}'
        return r.get('signatureToken') or r.get('token')


class Anonymous(Client):
    def __init__(self):
        self.username = None
        self.opener = urllib.request.build_opener()
        self.token = None


def check(name, code, body, expected_code, expected_text=None):
    global FAILS
    text = json.dumps(body, ensure_ascii=False) if not isinstance(body, str) else body
    ok = code == expected_code and (expected_text is None or expected_text in text)
    if not ok:
        FAILS += 1
    print(f"{'PASS' if ok else 'FAIL'} | {name} | expected {expected_code}{' ' + expected_text if expected_text else ''} | got {code} {text[:220]}")
    return ok


def report(kind='DB', status='SUCCESS', details=None, report_id=None, **extra):
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7)))
    body = {
        'reportId': report_id or f"{now:%Y%m%d-%H%M%S}-{kind}-{uuid.uuid4().hex[:8]}",
        'kind': kind, 'status': status,
        'startedAt': (now - datetime.timedelta(minutes=3)).isoformat(timespec='seconds'),
        'finishedAt': now.isoformat(timespec='seconds'),
        'location': f'db/{now:%Y-%m-%d_%H%M%S}', 'sizeBytes': 123456, 'fileCount': 3, 'checksum': 'sha256:abc',
        'message': 'test report', 'nasFreeBytes': 500 * 2**30, 'nasTotalBytes': 1000 * 2**30, 'host': 'api-test',
        'details': details if details is not None else {},
    }
    body.update(extra)
    return body


def settings_part():
    admin = Client('admin')
    code, s = admin.call('GET', '/backup-monitoring/settings')
    check('S1 admin reads settings', code, s, 200)
    v = s['version']
    base = {k: s[k] for k in ('rehearsalIntervalMonths', 'walMaxAgeMinutes', 'replicationMaxAgeHours', 'nasWarningPercent', 'nasCriticalPercent', 'allowedSources')}
    base['nightlyDeadline'] = s['nightlyDeadline'][:5]
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'version': v, 'reason': '  '})
    check('S2 save without a reason is refused', code, r, 400, 'BACKUP_SETTINGS_REASON_REQUIRED')
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'version': v - 1 if v > 0 else v + 7, 'reason': 'stale'})
    check('S3 save on an old version is refused', code, r, 409, 'BACKUP_SETTINGS_CHANGED')
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'allowedSources': ['not-an-ip'], 'version': v, 'reason': 'bad source'})
    check('S4 an allowed sender that is not an IP/CIDR is refused', code, r, 400, 'BACKUP_SETTINGS_SOURCE_INVALID')
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'nasWarningPercent': 95, 'nasCriticalPercent': 90, 'version': v, 'reason': 'levels'})
    check('S5 warning level above critical is refused', code, r, 400, 'BACKUP_SETTINGS_NAS_LEVEL_ORDER')
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'nightlyDeadline': '13:30', 'version': v, 'reason': 'deadline'})
    check('S6 deadline after 12:00 is refused', code, r, 400, 'BACKUP_SETTINGS_DEADLINE_INVALID')
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'rehearsalIntervalMonths': 0, 'version': v, 'reason': 'interval'})
    check('S7 rehearsal interval 0 is refused', code, r, 400)
    code, r = admin.call('POST', '/backup-monitoring/settings/report-key/revoke', {'version': v, 'reason': 'nothing to withdraw'})
    if not s.get('keySet'):
        check('S8 withdrawing when no key is set is refused', code, r, 409, 'BACKUP_REPORT_KEY_NOT_SET')
    senders = sorted(set(base['allowedSources']) | set(os.environ.get('SENDERS', '127.0.0.1/32').split(',')))
    code, r = admin.call('PUT', '/backup-monitoring/settings', {**base, 'allowedSources': senders, 'version': v,
                                                                 'reason': 'Phase B test: allow the test senders'})
    check('S9 valid save', code, r, 200)
    v = r['version']
    code, r = admin.call('POST', '/backup-monitoring/settings/report-key', {'version': v, 'reason': ''})
    check('S10 new key without a reason is refused', code, r, 400, 'BACKUP_SETTINGS_REASON_REQUIRED')
    code, r = admin.call('POST', '/backup-monitoring/settings/report-key', {'version': v, 'reason': 'Phase B test: first key'})
    check('S11 new key is made and returned once', code, r, 200, '"key"')
    key = r.get('key')
    code, again = admin.call('GET', '/backup-monitoring/settings')
    check('S12 the key is never read back (only the hint)', code, again, 200)
    if key and key in json.dumps(again):
        check('S12b key absent from settings view', 0, 'key leaked', 200)
    elif key:
        check('S12b hint is the last 4 characters', 200, again, 200, key[-4:])
    with open(os.environ['KEYFILE'], 'w') as f:
        f.write(key or '')


def intake_part():
    key = open(os.environ['KEYFILE']).read().strip()
    anon = Anonymous()
    post = lambda body, k=key: anon.call('POST', '/integrations/backup-reports', body, {'X-Backup-Report-Token': k} if k is not None else {})
    code, r = post(report(), None)
    check('I1 report without a key is refused', code, r, 401, 'BACKUP_REPORT_KEY_INVALID')
    code, r = post(report(), key[:-1] + ('A' if key[-1] != 'A' else 'B'))
    check('I2 report with a wrong key is refused', code, r, 401, 'BACKUP_REPORT_KEY_INVALID')
    code, r = post(report(kind='EVERYTHING'))
    check('I3 unknown kind is refused', code, r, 400)
    code, r = post(report(status='DONE'))
    check('I4 unknown status is refused', code, r, 400, 'BACKUP_REPORT_STATUS_INVALID')
    code, r = post(report(report_id='../../etc/passwd'))
    check('I5 report id outside the pattern is refused', code, r, 400)
    code, r = post(report(kind='RESTORE', status='PASSED', details={'database': 'db/x'}))
    check('I6 RESTORE report without mode is refused', code, r, 400, 'BACKUP_REPORT_RESTORE_MODE_INVALID')
    code, r = post(report(kind='DB', status='PASSED'))
    check('I7 a restore status on a DB report is refused', code, r, 400, 'BACKUP_REPORT_STATUS_INVALID')
    code, r = post(report(details={'blob': 'x' * 21000}))
    check('I8 details over 20000 characters are refused', code, r, 400)
    code, r = anon.call('POST', '/integrations/backup-reports', b'{not json', {'X-Backup-Report-Token': key})
    check('I9 a body that is not JSON is refused', code, r, 400)
    good = report(details={'serverVersion': '17.10', 'databaseBytes': 900 * 2**20})
    code, r = post(good)
    check('I10 a valid DB report is received (201)', code, r, 201, 'BKR-')
    number = r.get('reportNumber')
    code, r = post(good)
    check('I11 the same report again is a duplicate (200, same number)', code, r, 200, number or 'x')
    started = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7)))
    later = report(startedAt=started.isoformat(timespec='seconds'), finishedAt=(started - datetime.timedelta(hours=1)).isoformat(timespec='seconds'))
    code, r = post(later)
    check('I12 finished before started is refused', code, r, 400)
    print('REPORT_NUMBER', number)


def records_part():
    admin, approver = Client('admin'), Client('quality.lead1')
    code, c = admin.call('GET', '/backup-monitoring/restore-records/candidates')
    check('R1 admin lists the restore reports not yet recorded', code, c, 200)
    cands = c.get('data', [])
    if not cands:
        print('FAIL | R1b no RESTORE report to record (run restore.sh first)')
        global FAILS
        FAILS += 1
        return
    rep = cands[0]['reportNumber']
    code, r = admin.call('POST', '/backup-monitoring/restore-records', {'reportNumber': rep, 'reason': ' '})
    check('R2 recording without a reason is refused', code, r, 400, 'RESTORE_RECORD_REASON_REQUIRED')
    code, r = admin.call('POST', '/backup-monitoring/restore-records', {'reportNumber': 'BKR-1999-99999', 'reason': 'x'})
    check('R3 recording an unknown report is refused', code, r, 404)
    code, r = approver.call('POST', '/backup-monitoring/restore-records', {'reportNumber': rep, 'reason': 'not allowed'})
    check('R4 QA lead (no backup.rehearsal.record) cannot record', code, r, 403)
    code, rec = admin.call('POST', '/backup-monitoring/restore-records',
                           {'reportNumber': rep, 'reason': 'Planned restore rehearsal of December 2026 (Phase B test)', 'notes': 'checked verify.log'})
    check('R5 admin records the restore', code, rec, 200, 'RSR-')
    num, ver = rec.get('recordNumber'), rec.get('version')
    code, r = admin.call('POST', '/backup-monitoring/restore-records', {'reportNumber': rep, 'reason': 'twice'})
    check('R6 the same report cannot be recorded twice', code, r, 409, 'RESTORE_RECORD_ALREADY_RECORDED')
    code, d = admin.call('GET', f'/backup-monitoring/restore-records/{num}')
    check('R7 own record: canDecide false, ownRecord true', code, d, 200, '"canDecide": false')
    code, r = admin.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                         {'decision': 'APPROVED', 'version': ver, 'signatureToken': admin.sign()})
    check('R8 the person who recorded it cannot decide (SoD)', code, r, 403)
    code, d = approver.call('GET', f'/backup-monitoring/restore-records/{num}')
    check('R9 approver sees canDecide true', code, d, 200, '"canDecide": true')
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'REJECTED', 'comment': ' ', 'version': ver, 'signatureToken': approver.sign()})
    check('R10 rejecting without a comment is refused', code, r, 400, 'RESTORE_RECORD_COMMENT_REQUIRED')
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'APPROVED', 'version': ver, 'signatureToken': 'not-a-token'})
    check('R11 a false signature token is refused', code, r, 403, 'Electronic signature is invalid or expired')
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'MAYBE', 'version': ver, 'signatureToken': approver.sign()})
    check('R12 an unknown decision is refused', code, r, 400)
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'APPROVED', 'version': ver + 5, 'signatureToken': approver.sign()})
    check('R13 a decision on an old version is refused', code, r, 409, 'RESTORE_RECORD_CHANGED')
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'APPROVED', 'comment': 'Rehearsal evidence reviewed; acceptable.', 'version': ver, 'signatureToken': approver.sign()})
    check('R14 approver approves with an e-signature', code, r, 200, '"APPROVED"')
    check('R14b the signature id is kept', code, r, 200, '"signatureId": "')
    code, r = approver.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                            {'decision': 'REJECTED', 'comment': 'again', 'version': r.get('version', ver), 'signatureToken': approver.sign()})
    check('R15 a decided record cannot be decided again', code, r, 409, 'RESTORE_RECORD_ALREADY_DECIDED')
    code, o = admin.call('GET', '/backup-monitoring/overview')
    rehearsal = next((c for c in o.get('checks', []) if c.get('code') == 'REHEARSAL'), {})
    check('R16 an approved FAILED rehearsal is not counted as the last good rehearsal', code, rehearsal, 200)
    if num in json.dumps(rehearsal):
        check('R16b last good rehearsal must not be the FAILED one', 0, rehearsal, 200)
    print('RECORD_NUMBER', num)


def sod_part():
    """Run after granting quality.lead1 backup.rehearsal.record on the clone only: one person holding both permissions still cannot
    decide on the record they made (service check RESTORE_RECORD_SELF_DECISION and the database constraint)."""
    lead = Client('quality.lead1')
    code, c = lead.call('GET', '/backup-monitoring/restore-records/candidates')
    rep = (c.get('data') or [{}])[0].get('reportNumber')
    code, rec = lead.call('POST', '/backup-monitoring/restore-records', {'reportNumber': rep, 'reason': 'SoD test: same person records'})
    check('D1 a person holding record and approve records a restore', code, rec, 200, 'RSR-')
    num, ver = rec.get('recordNumber'), rec.get('version')
    code, d = lead.call('GET', f'/backup-monitoring/restore-records/{num}')
    check('D2 the screen hint: canDecide false for the own record', code, d, 200, '"canDecide": false')
    code, r = lead.call('POST', f'/backup-monitoring/restore-records/{num}/decision',
                        {'decision': 'APPROVED', 'comment': 'self', 'version': ver, 'signatureToken': lead.sign()})
    check('D3 deciding on a person own record is refused (SoD)', code, r, 403, 'RESTORE_RECORD_SELF_DECISION')
    code, d = lead.call('GET', f'/backup-monitoring/restore-records/{num}')
    check('D4 the record stays Pending Approval', code, d, 200, '"PENDING_APPROVAL"')
    print('RECORD_NUMBER', num)


def access_part():
    dco = Client('dco.test1')
    for path in ('/backup-monitoring/overview', '/backup-monitoring/reports', '/backup-monitoring/restore-records', '/backup-monitoring/settings'):
        code, r = dco.call('GET', path)
        check(f'A1 a person without backup permissions is refused {path}', code, r, 403)
    code, r = dco.call('PUT', '/backup-monitoring/settings', {'version': 0, 'reason': 'x'})
    check('A2 a person without backup.admin.manage cannot change settings', code, r, 403)
    approver = Client('quality.lead1')
    code, r = approver.call('GET', '/backup-monitoring/settings')
    check('A3 QA lead (no backup.admin.manage) cannot read settings', code, r, 403)
    code, r = approver.call('GET', '/backup-monitoring/overview')
    check('A4 QA lead can view the overview (backup.module.view)', code, r, 200)
    code, r = Anonymous().call('GET', '/backup-monitoring/overview')
    check('A5 no session is refused', code, r, 401 if code == 401 else 403)


if __name__ == '__main__':
    {'sod': sod_part, 'settings': settings_part, 'intake': intake_part, 'records': records_part, 'access': access_part}[sys.argv[1]]()
    print('FAILURES', FAILS)
    sys.exit(FAILS)
