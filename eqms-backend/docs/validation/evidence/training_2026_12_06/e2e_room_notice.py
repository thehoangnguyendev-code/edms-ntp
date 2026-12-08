"""DEV only (2026-12-06, DEC-TRAINING-2026-12-06-01): the people who prepare the training room are e-mailed. uat31.head.qa is named in Training Properties for the run and taken off at the
end. A test activity "RUN24 ROOM ..." is notified, its session postponed, then the activity cancelled; the e-mails are read from Mailhog. Nothing is deleted. DEVPW from the environment."""
import os, sys, json, time, quopri, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'training_2026_11_24'))
from lib24 import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')

KEEPER = 'uat31.head.qa'
email = sql(f"select email from app_users where username='{KEEPER}'")[0][0]
from email.header import decode_header, make_header
def mails(since):
    with urllib.request.urlopen('http://127.0.0.1:8025/api/v2/search?kind=to&query=' + email + '&limit=50') as r:
        items = json.loads(r.read())['items']
    out = []
    for m in items:
        subject = str(make_header(decode_header(m['Content']['Headers']['Subject'][0])))
        if m['Created'] >= since and ('phòng' in subject.lower() or 'room' in subject.lower()):
            out.append(subject)
    return out
def wait_for(since, n):
    end = time.time() + 150
    while time.time() < end:
        got = mails(since)
        if len(got) >= n: return got
        time.sleep(5)
    return mails(since)
def contacts(ids, reason):
    v = admin.call('GET', '/training/settings')['version']
    return admin.call('PUT', '/training/settings', {'version': v, 'venueContactUserIds': ids, 'reason': reason})

stamp = time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time() - 5))
before = sql("select count(*) from training_venue_contacts")[0][0]
check('0 nobody was named before the run', before == '0', before)
s = contacts([uid(KEEPER)], 'e2e 2026-12-06: room preparer named for the run')
check('1 Training Properties keeps the person', [c['id'] for c in s['venueContacts']] == [uid(KEEPER)], s.get('venueContacts'))
try:
    aid = new_activity(f'ROOM {int(time.time())}')
    sid = add_session(aid, 'CLASSROOM', 'OBSERVATION', 'RUN24 room notice topic', venue=room(7))
    link(aid, 'RUN24 material', sid)
    people_on(aid, sid, ['uat31.s1.pass1'])
    run_to_notified(aid)
    got = wait_for(stamp, 1)
    check('2 notified: one e-mail asks for the room', len(got) == 1, got)
    row = sql(f"select told_venue, told_on from training_venue_notices where session_id='{sid}'")
    check('3 what was told is recorded', bool(row) and row[0][0] == room(7), row)
    code, d, t = attempt(admin, 'POST', f'/training/sessions/{sid}/postpone', {'newDate': '2026-12-28', 'reason': 'RUN24 room e2e'})
    check('4 the session is postponed', code == 200, t)
    got = wait_for(stamp, 2)
    check('5 a second e-mail tells the new day', len(got) == 2, got)
    code, d, t = attempt(admin, 'POST', f'/training/activities/{aid}/cancel', {'version': get(aid)['version'], 'reason': 'RUN24 room e2e finished', 'signatureToken': sign(admin)})
    check('6 the training is cancelled', code == 200, t)
    got = wait_for(stamp, 3)
    check('7 a third e-mail releases the room', len(got) == 3, got)
    check('8 nothing is left on record for the session', sql(f"select count(*) from training_venue_notices where session_id='{sid}'")[0][0] == '0')
    audit = sql(f"select count(*) from audit_logs where entity_id='{aid}' and action='TRAINING_VENUE_NOTICE_SENT'")[0][0]
    check('9 the Audit Trail has the three notices', audit == '3', audit)
    for x in got: print('   mail:', x)
finally:
    s = contacts([], 'e2e 2026-12-06 finished: taken off again')
    check('10 DEV is back: nobody named', s['venueContacts'] == [], s.get('venueContacts'))
print(f'\n{sum(1 for r in results if r[1])} of {len(results)} checks passed')
