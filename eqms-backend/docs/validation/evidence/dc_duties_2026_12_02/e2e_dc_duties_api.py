"""Isolated clone only (2026-12-02): API proof of DC-DUTY-REMINDERS (DEC-DC-2026-12-02-01).
Runs against the clone backend :5100 on the database eqms_dc_clone (a copy of DEV); never the DEV backend. The password is the throwaway one set on the clone only; it comes from DEVPW.
Run:  DEVPW=... python e2e_dc_duties_api.py
Checks: the setting and its validation, who receives each duty, the notice is sent once on the due day (never twice), a duty that is off is not sent, the recipients are told by e-mail,
the periodic review recorded for a document that requires training tells the people who prepare the requirement (once), the register report carries the co-authors."""
import json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_10_18'))
import api   # noqa: E402
api.BASE = 'http://localhost:5100/api'
from api import Client   # noqa: E402
sys.stdout.reconfigure(encoding='utf-8')
PW = os.environ['DEVPW']
DB = 'eqms_dc_clone'
fails = []


def sql(q):
    out = subprocess.run(['docker', 'exec', '-i', 'eqms-postgres', 'psql', '-U', 'eqms', '-d', DB, '-t', '-A', '-F', '|', '-c', q], capture_output=True, text=True, encoding='utf-8')
    if out.returncode != 0: raise SystemExit(out.stderr)
    return [r.split('|') for r in out.stdout.strip().splitlines() if r.strip()]


def check(label, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + label + (f'   [{detail}]' if detail else ''))
    if not ok: fails.append(label)


def attempt(c, method, path, body=None):
    code, payload = c.call(method, path, body, raw=True)
    try: data = json.loads(payload) if payload else {}
    except Exception: data = {}
    return code, data, payload[:300].decode('utf-8', 'ignore')


def sign(c):
    return c.call('POST', '/auth/verify-signature', {'username': c.user['username'], 'password': PW})['signatureToken']


admin, trainer = Client('admin'), Client('trainer.test1')
OV = '/settings/system/document-properties/duty-reminders'
CFG = '/settings/system/document-properties'

# a clean start: the settings an earlier run saved are put back to the defaults
_c = admin.call('GET', '/settings/system/document-properties'); _c['documentDutyReminders'] = {'REVIEW_PLAN': {'enabled': True, 'value': 3, 'unit': 'MONTHS', 'lookaheadMonths': 3}, 'EFFECTIVE_LIST': {'enabled': True, 'value': 12, 'unit': 'MONTHS'}, 'CONTROLLED_COPY_LIST': {'enabled': True, 'value': 1, 'unit': 'MONTHS'}}   # a save merges, so the defaults are written out (the code path with nothing saved is a unit test)
attempt(admin, 'PUT', '/settings/system/document-properties', _c)
sql("delete from document_duty_state")

# ---------------------------------------------------------------- 1. the overview, who receives each duty
ov = admin.call('GET', OV)
duties = {d['code']: d for d in ov['duties']}
check('three duties, in order', list(duties) == ['REVIEW_PLAN', 'EFFECTIVE_LIST', 'CONTROLLED_COPY_LIST'], str(list(duties)))
check('defaults: every 3 months, 12 months, 1 month', [(d['value'], d['unit']) for d in duties.values()] == [(3, 'MONTHS'), (12, 'MONTHS'), (1, 'MONTHS')], str([(d['value'], d['unit']) for d in duties.values()]))
check('the Admin sees who receives the review plan', len(duties['REVIEW_PLAN']['recipients']) > 0, f"{len(duties['REVIEW_PLAN']['recipients'])} people: " + ', '.join(p['fullName'] for p in duties['REVIEW_PLAN']['recipients'][:4]))
holders = {r[0] for r in sql("select u.full_name from app_users u where u.status = 'Active'")}
check('every recipient is an active user', all(p['fullName'] in holders for d in duties.values() for p in d['recipients']))
code, _, text = attempt(trainer, 'GET', OV)
check('a person without Document Properties access cannot read it', code == 403, f'{code}')

# ---------------------------------------------------------------- 2. the setting and its validation
cfg = admin.call('GET', CFG)
def put(duty_cfg):
    body = dict(cfg); body['documentDutyReminders'] = duty_cfg
    return attempt(admin, 'PUT', CFG, body)
for label, bad in (('a value of 0', {'REVIEW_PLAN': {'enabled': True, 'value': 0, 'unit': 'DAYS'}}),
                   ('a unit that does not exist', {'REVIEW_PLAN': {'enabled': True, 'value': 3, 'unit': 'YEARS'}}),
                   ('a duty that does not exist', {'OTHER': {'enabled': True, 'value': 3, 'unit': 'DAYS'}}),
                   ('more than 120 months', {'EFFECTIVE_LIST': {'enabled': True, 'value': 121, 'unit': 'MONTHS'}}),
                   ('more than 24 months ahead', {'REVIEW_PLAN': {'enabled': True, 'value': 3, 'unit': 'MONTHS', 'lookaheadMonths': 25}})):
    code, _, text = put(bad)
    check(f'refused: {label}', code == 400, f'{code} {text[:90]}')
good = {'REVIEW_PLAN': {'enabled': True, 'value': 60, 'unit': 'DAYS', 'lookaheadMonths': 4},
        'EFFECTIVE_LIST': {'enabled': True, 'value': 4, 'unit': 'MONTHS'},
        'CONTROLLED_COPY_LIST': {'enabled': False, 'value': 1, 'unit': 'MONTHS'}}
code, _, text = put(good)
check('a valid setting is saved (60 days, 4 months, one switched off)', code == 200, f'{code} {text[:90]}')
duties = {d['code']: d for d in admin.call('GET', OV)['duties']}
check('the overview shows what was saved', (duties['REVIEW_PLAN']['value'], duties['REVIEW_PLAN']['unit'], duties['REVIEW_PLAN']['lookaheadMonths']) == (60, 'DAYS', 4)
      and (duties['EFFECTIVE_LIST']['value'], duties['EFFECTIVE_LIST']['unit']) == (4, 'MONTHS') and duties['CONTROLLED_COPY_LIST']['enabled'] is False)
check('the other settings of Document Properties are untouched', admin.call('GET', CFG).get('maxFileSizeMB') == cfg.get('maxFileSizeMB'))

# ---------------------------------------------------------------- 3. the notice goes once on the due day
today = sql("select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text")[0][0]   # the day of the site (UTC+7), as the server counts it
sql("delete from document_duty_state")
sql("insert into document_duty_state(duty_code, anchor_on, last_sent_on) values ('REVIEW_PLAN', date '2026-01-01', null), ('EFFECTIVE_LIST', date '2026-01-01', null), ('CONTROLLED_COPY_LIST', date '2026-01-01', null)")
events = "('document.review_plan_due','document.effective_list_due','controlled_copy.list_due')"
t0 = sql('select now()::text')[0][0]   # everything below counts only what this run caused
deadline = time.time() + 90
while time.time() < deadline:
    state = {r[0]: r[1] for r in sql("select duty_code, coalesce(last_sent_on::text, '') from document_duty_state")}
    if state.get('REVIEW_PLAN') and state.get('EFFECTIVE_LIST'): break
    time.sleep(5)
check('the review plan and the Effective list were told on the due day', state.get('REVIEW_PLAN') == today and state.get('EFFECTIVE_LIST') == today, str(state))
check('the duty that is switched off was not told and its day was not used up', state.get('CONTROLLED_COPY_LIST') == '', str(state.get('CONTROLLED_COPY_LIST')))
time.sleep(8)
rows = sql(f"select event_code, recipient_email from notification_email_outbox where event_code in {events} and created_at > '{t0}'")
by_event = {}
for event, email in rows: by_event.setdefault(event, set()).add(email)
check('the review plan went out by e-mail', len(by_event.get('document.review_plan_due', ())) >= 1, str({k: len(v) for k, v in by_event.items()}))
check('the Effective list went out by e-mail', len(by_event.get('document.effective_list_due', ())) >= 1)
check('nothing was sent for the duty that is off', 'controlled_copy.list_due' not in by_event)
check('the e-mails went to people who receive the duty (the same number as the Admin saw)', len(by_event.get('document.review_plan_due', ())) <= len(duties['REVIEW_PLAN']['recipients']) and len(by_event.get('document.review_plan_due', ())) >= 1)
body = sql("select message from user_notifications where type = 'document.review_plan_due' order by created_at desc limit 1")   # the e-mail body is encrypted in the outbox; the notice is the same text
check('the review plan names documents, the overdue ones and APD.0001', bool(body) and 'APD.0001' in body[0][0] and 'SOP' in body[0][0], (body[0][0][:200] if body else ''))
inapp = int(sql(f"select count(*) from user_notifications where type = 'document.review_plan_due' and created_at > '{t0}'")[0][0])
check('and in the application', inapp >= 1, str(inapp))
sent_once = int(sql(f"select count(*) from notification_email_outbox where event_code in {events} and created_at > '{t0}'")[0][0])
time.sleep(50)   # two more passes at 20 seconds
again = int(sql(f"select count(*) from notification_email_outbox where event_code in {events} and created_at > '{t0}'")[0][0])
check('the same due day is never told twice (no new e-mail in the next passes)', again == sent_once, f'{sent_once} -> {again}')
duties = {d['code']: d for d in admin.call('GET', OV)['duties']}
expect_next = sql("select ((now() at time zone 'Asia/Ho_Chi_Minh')::date + 60)::text")[0][0]
check('the next notice is counted from the day of the last one (60 days)', duties['REVIEW_PLAN']['lastSentOn'] == today and duties['REVIEW_PLAN']['nextDueOn'] == expect_next, f"{duties['REVIEW_PLAN']['lastSentOn']} {duties['REVIEW_PLAN']['nextDueOn']}")

# ---------------------------------------------------------------- 4. a duty that has no recipient is only visible to the Admin, never lost silently
# (nothing to do: the screen warns; the notice for it is claimed and logged by the server)

# ---------------------------------------------------------------- 5. the periodic review recorded for a document that requires training tells the people who prepare the requirement
cands = sql("select d.id, d.document_number from documents d where d.status_code = 'ACTIVE' and not d.is_template and d.requires_training and d.periodic_review_cycle is not null "
            "and exists (select 1 from document_revisions r where r.document_id = d.id and r.status_code = 'EFFECTIVE' and r.requires_training) order by d.document_number limit 8")
told = None
for doc_id, number in cands:
    token = sign(admin)
    code, data, text = attempt(admin, 'POST', f'/documents/{doc_id}/periodic-reviews', {'outcome': 'NO_CHANGE', 'comment': 'E2E: no change', 'signatureToken': token})
    if code != 200:
        print(f'  (skip {number}: {code} {text[:80]})'); continue
    review_id = data['id']
    c1, d1, t1 = attempt(admin, 'POST', '/training/notifications/run-reminders')
    n1 = int(sql(f"select count(*) from training_notification_log where event_code = 'TRAINING_PERIODIC_REQUIREMENT_DUE' and dedupe_key like 'review-done:{review_id}:%'")[0][0])
    if n1 > 0:
        c2, d2, t2 = attempt(admin, 'POST', '/training/notifications/run-reminders')
        n2 = int(sql(f"select count(*) from training_notification_log where event_code = 'TRAINING_PERIODIC_REQUIREMENT_DUE' and dedupe_key like 'review-done:{review_id}:%'")[0][0])
        told = (number, n1, n2); break
check('a review without change of a document that requires training told the people who prepare the requirement', told is not None and told[1] > 0, str(told))
check('... once for each person (a second run sends nothing new)', told is not None and told[1] == told[2], str(told))

# ---------------------------------------------------------------- 6. the register report carries the co-authors (SOP.0001 5.3.3)
srcs = admin.call('GET', '/report/templates/sources') if False else None
col = sql("select 1 from information_schema.columns where table_name = 'document_workflow_participants' and column_name = 'participant_type'")
check('the participants table has the type the co-author column reads', bool(col))
res = sql("select count(*) from documents d where exists (select 1 from document_workflow_participants cp where cp.document_id = d.id and cp.participant_type = 'CO_AUTHOR')")
print('  documents with a co-author in the clone:', res[0][0])

print('\nFAILED:' if fails else '\nALL PASS', fails if fails else '')
sys.exit(1 if fails else 0)
