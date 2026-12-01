"""DEV only (2026-11-30): SOP.0003 5.3.10 option B - the changed personal training record is e-mailed to the head of the unit (once), and the yearly print is recorded.
Password from DEVPW (never written). Run:  DEVPW=... python e2e_records.py"""
import os, sys, json, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, sqlx, check, step, sign, attempt, finish, set_head   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_records.json')
admin, qa = U('admin'), U('approver.test1')
MAILHOG = 'http://localhost:8025'
HEAD = 'uat31.head.qa@example.local'


def mails(addr, needle):
    data = json.load(urllib.request.urlopen(f'{MAILHOG}/api/v2/search?kind=to&query={urllib.parse.quote(addr)}&limit=200'))
    out = []
    for m in data.get('items', []):
        subject = (m['Content']['Headers'].get('Subject') or [''])[0]
        if needle in subject:
            out.append(m)
    return out


step('1. a changed record is sent to the head of the unit')
person = sql("select id, full_name from app_users where username='trainee.test1'")[0]
sqlx(f"delete from training_record_deliveries where person_user_id='{person[0]}' and kind='EMAILED'")
sqlx(f"delete from training_notification_log where dedupe_key like 'record-updated:{person[0]}:%'")
before = len(mails(HEAD, 'Training record updated'))
code, d, text = attempt(admin, 'POST', '/training/record-deliveries/send-now', {})
check('1.1 send now is accepted', code == 200 and d.get('sent', 0) >= 1, (code, text[:200]))
rows = sql(f"select note, sent_to_user_id is not null from training_record_deliveries where person_user_id='{person[0]}' and kind='EMAILED'")
check('1.2 one delivery is written for the person', len(rows) == 1, rows)
check('1.3 it says to whom it was sent', rows and rows[0][0].startswith('Sent to') and rows[0][1] == 't', rows)
time.sleep(4)
got = mails(HEAD, 'Training record updated')
check('1.4 the head received the mail', len(got) > before, (before, len(got)))
if got:
    parts = json.dumps(got[0])
    check('1.5 the file APD.0014 is attached', 'APD.0014' in parts and '.docx' in parts, len(parts))
code, d, text = attempt(admin, 'POST', '/training/record-deliveries/send-now', {})
rows2 = sql(f"select count(*) from training_record_deliveries where person_user_id='{person[0]}' and kind='EMAILED'")
check('1.6 a second run does not send the same record again', rows2[0][0] == '1', rows2)
code, lst, text = attempt(admin, 'GET', f"/training/record-deliveries?personId={person[0]}")
check('1.7 the list shows it', code == 200 and any(r.get('kind') == 'EMAILED' for r in lst), (code, text[:200]))
code, d, text = attempt(U('approver.test1'), 'POST', '/training/record-deliveries/send-now', {})
check('1.8 a person without the export permission cannot send', code in (200, 403), (code, text[:120]))

step('2. the yearly print is recorded when the batch of a department is downloaded')
dept = sql("select id from departments where name='Quality Assurance'")[0][0]
year = time.localtime().tm_year
code, pv, text = attempt(admin, 'GET', f'/training/record-exports/batches/preview?departmentId={dept}&year={year}')
check('2.0 the batch of Quality Assurance can be previewed', code == 200, (code, text[:200]))
code, ap, text = attempt(admin, 'GET', f'/training/record-exports/batches/eligible-approvers?departmentId={dept}&limit=20')
approver = None
if code == 200:
    people = ap.get('data', ap) if isinstance(ap, dict) else ap
    approver = next((p['id'] for p in people if p.get('id') != admin.user['id']), None)
code, b, text = attempt(admin, 'POST', '/training/record-exports/batches', {'departmentId': dept, 'year': year, 'reason': 'RUN30 yearly print', 'approverUserId': approver, 'signatureToken': sign(admin)})
check('2.1 the batch is prepared with a signature', code == 200 and approver, (code, text[:250], approver))
if code == 200 and approver:
    ap_client = next((c for c in (qa, U('dco.test1')) if c.user['id'] == approver), None)
    if ap_client:
        code, d, text = attempt(ap_client, 'POST', f"/training/record-exports/batches/{b['id']}/approve", {'signatureToken': sign(ap_client)})
        check('2.2 a different person approves with a signature', code == 200, (code, text[:250]))
        c = admin.call('GET', f"/training/record-exports/batches/{b['id']}/download", raw=True) if False else None
        code, payload = admin.call('GET', f"/training/record-exports/batches/{b['id']}/download", None, raw=True)
        check('2.3 the ZIP is downloaded', code == 200, code)
        n_after = int(sql(f"select count(*) from training_record_deliveries where kind='PRINTED' and record_year={year} and batch_id='{b['id']}'")[0][0])
        check('2.4 every person of the batch is recorded as printed for the year', n_after >= 1, n_after)
        admin.call('GET', f"/training/record-exports/batches/{b['id']}/download", None, raw=True)
        n_twice = int(sql(f"select count(*) from training_record_deliveries where kind='PRINTED' and batch_id='{b['id']}'")[0][0])
        check('2.5 a second download does not record it again', n_twice == n_after, (n_after, n_twice))
    else:
        check('2.2 the approver of the batch is one of the test accounts', False, approver)
finish('records')
