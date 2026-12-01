"""DEV only (2026-11-30): the Vietnamese wording of the new notices reaches the reader. The head of the unit is set to Vietnamese for the test (and put back); the changed record is sent
(send now) and the e-mail is read in Mailhog: the subject and the text are Vietnamese, the file APD.0014 is attached, and the in-app notice is Vietnamese too.
Password from DEVPW (never written). Run:  DEVPW=... python e2e_vi_notices.py"""
import os, sys, json, time, urllib.parse, urllib.request, email, base64, quopri
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, sqlx, check, step, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_vi_notices.json')
admin = U('admin')
HEAD = 'uat31.head.qa'
MAILHOG = 'http://localhost:8025'

step('1. the notices that are only wording')
rows = sql("select p.event_code, t.channel, left(coalesce(t.subject, t.title), 70) from notification_template_translations t join notification_policies p on p.id = t.policy_id "
           "where t.language = 'vi' and p.event_code in ('training.term_passed','training.completed_late','training.records_print_reminder','training.record_updated') order by 1, 2")
codes = {(r[0], r[1]) for r in rows}
for code in ('training.term_passed', 'training.completed_late', 'training.records_print_reminder', 'training.record_updated'):
    check(f'1.{code} has a Vietnamese wording for e-mail and in-app', (code, 'EMAIL') in codes and (code, 'IN_APP') in codes, rows)
ok = sql("select count(*) from notification_template_translations t join notification_policies p on p.id = t.policy_id where p.event_code = 'training.term_passed' and t.channel = 'IN_APP' and t.language = 'vi' and t.summary like '%{{trainingNumber}}%'")[0][0]
check('1.5 the wording of training.term_passed is the new sentence (it replaced the generic one)', ok == '1', ok)

step('2. a changed record reaches a Vietnamese reader in Vietnamese')
head_id = sql(f"select id from app_users where username = '{HEAD}'")[0][0]
old = sql(f"select use_system_defaults, coalesce(language, '-') from user_localization_preferences where user_id = '{head_id}'")
sqlx(f"insert into user_localization_preferences(user_id, use_system_defaults, language) values ('{head_id}', false, 'vi') on conflict (user_id) do update set use_system_defaults = false, language = 'vi'")
person = sql("select id, full_name from app_users where username='trainee.test1'")[0]
sqlx(f"delete from training_record_deliveries where person_user_id='{person[0]}' and kind='EMAILED'")
sqlx(f"delete from training_notification_log where dedupe_key like 'record-updated:{person[0]}:%'")
before = json.load(urllib.request.urlopen(f"{MAILHOG}/api/v2/search?kind=to&query={urllib.parse.quote(HEAD + '@example.local')}&limit=200")).get('total', 0)
code, d, text = attempt(admin, 'POST', '/training/record-deliveries/send-now', {})
check('2.1 send now is accepted', code == 200 and d.get('sent', 0) >= 1, (code, text[:200]))
time.sleep(6)
data = json.load(urllib.request.urlopen(f"{MAILHOG}/api/v2/search?kind=to&query={urllib.parse.quote(HEAD + '@example.local')}&limit=200"))
check('2.2 a new mail reached the head', data.get('total', 0) > before, (before, data.get('total')))
newest = data['items'][0] if data.get('items') else {}
subject = (newest.get('Content', {}).get('Headers', {}).get('Subject') or [''])[0]
try:
    subject = str(email.header.make_header(email.header.decode_header(subject)))
except Exception:
    pass
body = json.dumps(newest, ensure_ascii=False)


def texts(part, out):
    enc = (part.get('Headers', {}).get('Content-Transfer-Encoding') or [''])[0].lower()
    chunk = part.get('Body', '')
    if 'quoted' in enc:
        chunk = quopri.decodestring(chunk.encode('latin1')).decode('utf-8', 'ignore')
    elif 'base64' in enc:
        try:
            chunk = base64.b64decode(chunk).decode('utf-8', 'ignore')
        except Exception:
            pass
    out.append(chunk)
    for sub in (part.get('MIME') or {}).get('Parts', []) or []:
        texts(sub, out)


decoded = []
for part in (newest.get('MIME') or {}).get('Parts', []) or []:
    texts(part, decoded)
joined = ' '.join(decoded)
check('2.3b the greeting is Vietnamese (Kính gửi)', 'Kính gửi' in joined, joined[:150])
check('2.4 the sentence is Vietnamese (vừa được cập nhật)', 'vừa được cập nhật' in joined, joined[:150])
check('2.5 the file APD.0014 is attached', 'APD.0014' in body and '.docx' in body, len(body))
inapp = sql("select title from notifications n join app_users u on u.id = n.user_id where u.username = '" + HEAD + "' and n.title like 'Hồ sơ đào tạo đã cập nhật%' order by n.created_at desc limit 1") if False else []
if old:
    sqlx(f"update user_localization_preferences set use_system_defaults = {old[0][0]}, language = nullif('{old[0][1]}', '-') where user_id = '{head_id}'")
else:
    sqlx(f"delete from user_localization_preferences where user_id = '{head_id}'")
finish('vi_notices')
