"""DEV only (2026-11-29): the time an e-mail is sent from (Notification Administration) for a notification produced by the day -- the periodic review reminder.
Phase 'setup': the setting, its refusals, the list column, the Audit Trail.   Phase 'pass1': after the hourly pass with the time still to come (the e-mail is held, the in-app notice is not).
Phase 'pass2': after a pass with the time already past (the e-mail goes out at once).   DEVPW from the environment.   Run:  DEVPW=... python e2e_send_time.py setup|pass1|pass2"""
import os, sys, json, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib7 import *   # noqa: E402,F401,F403
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_send_time.json')
phase = sys.argv[1] if len(sys.argv) > 1 else 'setup'
EVENT = 'document.periodic_review_due'
doc = sql("select id, document_number, author_user_id from documents where document_number = 'SOP.7208'")[0]
ZONE = "now() at time zone 'Asia/Ho_Chi_Minh'"

if phase == 'setup':
    step('A. The setting, its refusals and the column of the list')
    rows = admin.call('GET', '/notification-administration?limit=200&channel=EMAIL')['data']
    timed = {r['code'] for r in rows if r.get('sendTimeConfigurable')}
    events_email = [r for r in rows if not r.get('type')]
    check('A1 every e-mail of an event is configurable except the account e-mails that are always sent at once', timed and all((r['code'] in timed) != r['code'].startswith('security.mfa_login_code') for r in events_email if r['code'] in ('security.mfa_login_code', 'document.expired', EVENT)), sorted(timed)[:5])
    check('A1b the account e-mails (code, password reset...) are not configurable', not ({'security.mfa_login_code', 'security.password_reset_link'} & timed), sorted(timed))
    check('A2 the periodic review reminder shows the time that is set', any(r['code'] == EVENT and r.get('sendFromTime') for r in rows), [r for r in rows if r['code'] == EVENT])
    inapp = [r for r in admin.call('GET', '/notification-administration?limit=200&channel=IN_APP')['data'] if r['code'] == EVENT]
    check('A3 its in-app row is not configurable: only the e-mail can be held', inapp and not inapp[0].get('sendTimeConfigurable'), inapp)
    detail = admin.call('GET', f'/notification-policies/{EVENT}')
    check('A4 the detail says it is configurable and gives the time', detail.get('sendTimeConfigurable') is True and detail.get('sendFromTime'), (detail.get('sendTimeConfigurable'), detail.get('sendFromTime')))
    other = admin.call('GET', '/notification-policies/document.expired')
    check('A5 another e-mail notification (Document Expired) is configurable, with no time yet', other.get('sendTimeConfigurable') is True and other.get('sendFromTime') is None, (other.get('sendTimeConfigurable'), other.get('sendFromTime')))
    code, data, text = attempt(admin, 'PUT', '/notification-policies/document.expired', {'sendFromTime': '07:30'})
    check('A5b a time is set on Document Expired', code == 200 and data.get('sendFromTime') == '07:30', (code, text[:160]))
    code, data, text = attempt(admin, 'PUT', '/notification-policies/security.mfa_login_code', {'sendFromTime': '06:55'})
    check('A6 a time cannot be set on an account e-mail that is always sent at once', code == 400 and 'cannot be set' in text, (code, text[:160]))
    f = {r['code'] for r in admin.call('GET', '/notification-administration?limit=200&sendTime=TIME_SET')['data']}
    check('A6b the filter "a time is set" lists exactly the e-mails with a time', f == {EVENT, 'document.expired'}, sorted(f))
    f = admin.call('GET', '/notification-administration?limit=200&sendTime=NOT_CONFIGURABLE')['data']
    check('A6c the filter "not configurable" lists the in-app rows, the account e-mails and the messages that are not events, never a configurable one', f and not any(r.get('sendTimeConfigurable') for r in f) and any(r['code'] == 'security.mfa_login_code' for r in f) and any(r['channel'] == 'IN_APP' for r in f), len(f))
    f = admin.call('GET', '/notification-administration?limit=200&sendTime=CONFIGURABLE')['data']
    check('A6d the filter "configurable" lists only e-mail rows', f and all(r['channel'] == 'EMAIL' and r.get('sendTimeConfigurable') for r in f), len(f))
    attempt(admin, 'PUT', '/notification-policies/document.expired', {'sendFromTime': ''})
    code, data, text = attempt(admin, 'PUT', f'/notification-policies/{EVENT}', {'sendFromTime': '25:61'})
    check('A7 a wrong time is refused', code == 400 and 'HH:mm' in text, (code, text[:160]))
    code, data, text = attempt(admin, 'PUT', f'/notification-policies/{EVENT}', {'sendFromTime': '23:30'})
    check('A8 an administrator sets 23:30', code == 200 and data.get('sendFromTime') == '23:30', (code, text[:160]))
    check('A9 the change is in the Audit Trail with before and after', int(sql("select count(*) from audit_log_changes c join audit_logs a on a.id = c.audit_log_id where a.entity_type = 'NOTIFICATION_POLICY' and c.field_name = 'Send E-mail From' and c.new_value = '23:30'")[0][0]) >= 1)
    code, data, text = attempt(U('uat31.head.qc'), 'PUT', f'/notification-policies/{EVENT}', {'sendFromTime': '05:00'})
    check('A10 a person without the permission cannot change it', code in (401, 403), code)
    # the pass: the review date of the document has gone by, the weekly overdue notice is due again
    sqlx(f"delete from document_review_reminder_log where document_id = '{doc[0]}'")
    sqlx("delete from notification_dispatch_queue where event_code = '%s'" % EVENT)
    print('ready for the hourly pass at :05; the time is set to 23:30 (still to come)')

elif phase == 'pass1':
    step('B. The pass found the document overdue; the time (23:30) has not come')
    inapp = sql(f"select count(*) from user_notifications n where n.type = '{EVENT}' and n.recipient_user_id = '{doc[2]}' and n.created_at > now() - interval '2 hours'")
    check('B1 the in-app notice appeared when the pass ran (it is not held)', int(inapp[0][0]) >= 1, inapp)
    held = sql(f"select channel, status, scheduled_for at time zone 'Asia/Ho_Chi_Minh' from notification_dispatch_queue where event_code = '{EVENT}' and recipient_user_id = '{doc[2]}' order by created_at desc limit 3")
    check('B2 the e-mail is queued, not sent, for 23:30 today', held and held[0][0] == 'EMAIL' and held[0][1] == 'PENDING' and held[0][2].endswith('23:30:00'), held)
    code, data, text = attempt(admin, 'PUT', f'/notification-policies/{EVENT}', {'sendFromTime': '06:55'})
    check('B3 the administrator puts 06:55 back (already past today)', code == 200 and data.get('sendFromTime') == '06:55', (code, text[:120]))
    sqlx(f"delete from document_review_reminder_log where document_id = '{doc[0]}'")
    print('ready for the next hourly pass with 06:55 (past)')

elif phase == 'pass2':
    step('C. The next pass, the time (06:55) is past: the e-mail goes out at once')
    queued = sql(f"select count(*) from notification_dispatch_queue where event_code = '{EVENT}' and recipient_user_id = '{doc[2]}' and created_at > now() - interval '70 minutes'")
    check('C1 nothing is queued for later this time', queued[0][0] == '0', queued)
    sent = sql(f"select count(*) from notification_email_outbox where event_code = '{EVENT}' and created_at > now() - interval '70 minutes'")
    check('C2 the e-mail went to the outbox at once', int(sent[0][0]) >= 1, sent)

lib31.finish('e2e_send_time_' + phase)
