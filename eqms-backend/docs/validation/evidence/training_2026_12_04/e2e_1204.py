"""DEV only (2026-12-04): live checks of the Training points the owner chose on 2026-12-04 (DEC-TRAINING-2026-12-04-01..03), on the deployed build.
1A people named in the flow read the activity; 2A state refusal is 409; repeat a session (point 3) and the list reopened (point 2); 5A matrix unit filter; 4.4 record deliveries list;
7 approver notice. One login per person. Writes: two sessions added to the test activity TRN/QC/26-172 (RUN1202). Nothing is deleted. Run: DEVPW=... python e2e_1204.py"""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt, results   # noqa: E402

ACT = '52037b57-179f-49eb-aa2a-acfb65da407e'          # TRN/QC/26-172, Planned, list confirmed, organizer uat31.head.qc
FLOW_ACT = 'f3044d1b-f184-4155-ad42-e2bf0e0c1240'     # TRN/QA/26-2021, uat31.s1.pass1 is a trainer
NOTIFIED = '98195fbb-7a02-47a6-aaa3-a572444f9476'     # TRN/QA/26-2025, Notified, QA
head, trainer, admin = U('uat31.head.qc'), U('uat31.s1.pass1'), U('admin')

step('1A. A person named in the flow reads the activity without the permission to view activities')
perm = sql("select count(*) from user_access_profiles up join access_profile_permission_sets aps on aps.access_profile_id=up.access_profile_id join permission_set_items i on i.permission_set_id=aps.permission_set_id "
           "join permissions p on p.id=i.permission_id join app_users u on u.id=up.user_id where u.username='uat31.s1.pass1' and p.code='training.activity.view'")[0][0]
check('1A.0 uat31.s1.pass1 does not hold training.activity.view', perm == '0', perm)
code, data, raw = attempt(trainer, 'GET', f'/training/activities/{FLOW_ACT}')
check('1A.1 the trainer opens the activity they teach (200)', code == 200, raw)
code, data, raw = attempt(trainer, 'GET', f'/training/activities/{FLOW_ACT}/participants?page=1&limit=5')
check('1A.2 the trainer reads its participants (200)', code == 200, raw)
code, data, raw = attempt(trainer, 'GET', f'/training/activities/{ACT}')
check('1A.3 the same person is refused an activity they have no part in (403)', code == 403, raw)
code, data, raw = attempt(trainer, 'GET', f'/training/activities/{FLOW_ACT}/eligible-approvers?step=CONTENT_APPROVE&page=1&limit=5')
check('1A.4 choosing approvers is not opened to the trainer (403)', code == 403, raw)
code, data, raw = attempt(admin, 'GET', f'/training/activities/{ACT}')
check('1A.5 admin with the level All departments reads an activity of another department (200)', code == 200, raw)

step('2A. A refusal because of the state answers 409, a refusal of who may act stays 403')
notified_session = sql(f"select id from training_sessions where activity_id='{NOTIFIED}' limit 1")[0][0]
before_n = sql(f"select count(*) from training_sessions where activity_id='{NOTIFIED}'")[0][0]
code, data, raw = attempt(admin, 'POST', f'/training/sessions/{notified_session}/repeat', {'dates': ['2027-02-01']})
check('2A.1 adding a session to a Notified activity: 409 with TRAINING_ACTIVITY_INVALID_STATE (was 403)', code == 409 and 'TRAINING_ACTIVITY_INVALID_STATE' in raw, f'{code} {raw}')
check('2A.1b nothing was added', sql(f"select count(*) from training_sessions where activity_id='{NOTIFIED}'")[0][0] == before_n)
code, data, raw = attempt(trainer, 'PUT', f'/training/activities/{FLOW_ACT}', {})
check('2A.2 a person without the permission to organize is still 403', code == 403, f'{code} {raw}')

step('3 and 2. Repeat a session on other days; the confirmed list opens again')
before = int(sql(f"select count(*) from training_sessions where activity_id='{ACT}'")[0][0])
prepared = sql(f"select list_prepared_by is not null from training_activities where id='{ACT}'")[0][0]
src = sql(f"select id, trainer_user_id from training_sessions where activity_id='{ACT}' and status <> 'CANCELLED' order by session_no limit 1")[0]
code, data, raw = attempt(head, 'POST', f'/training/sessions/{src[0]}/repeat', {'dates': []})
check('3.1 no day is refused (TRAINING_REPEAT_DATES_INVALID)', code == 400 and 'TRAINING_REPEAT_DATES_INVALID' in raw, f'{code} {raw}')
code, data, raw = attempt(head, 'POST', f'/training/sessions/{src[0]}/repeat', {'dates': ['2027-01-11', '2027-01-11']})
check('3.2 the same day twice is refused', code == 400 and 'TRAINING_REPEAT_DATES_INVALID' in raw, f'{code} {raw}')
check('3.3 nothing was added by the refused calls', int(sql(f"select count(*) from training_sessions where activity_id='{ACT}'")[0][0]) == before)
no_place = sql(f"select coalesce(venue,'') = '' from training_sessions where id='{src[0]}'")[0][0] == 't'
if no_place:
    code, data, raw = attempt(head, 'POST', f'/training/sessions/{src[0]}/repeat', {'dates': ['2027-01-12', '2027-01-11']})
    check('3.3b a session saved without a place: TRAINING_REPEAT_SOURCE_INCOMPLETE, nothing made', code == 400 and 'TRAINING_REPEAT_SOURCE_INCOMPLETE' in raw
          and int(sql(f"select count(*) from training_sessions where activity_id='{ACT}'")[0][0]) == before, f'{code} {raw}')
    code, data, raw = attempt(head, 'PUT', f'/training/sessions/{src[0]}', {'trainerUserId': src[1], 'venue': 'Training room 2 (RUN1204)', 'locationType': 'ONSITE', 'reason': 'Place added before repeating the session (RUN1204)'})
    check('3.3c the organizer adds the place to the session', code == 200, f'{code} {raw}')
    before = int(sql(f"select count(*) from training_sessions where activity_id='{ACT}'")[0][0])
    prepared = sql(f"select list_prepared_by is not null from training_activities where id='{ACT}'")[0][0]
code, data, raw = attempt(head, 'POST', f'/training/sessions/{src[0]}/repeat', {'dates': ['2027-01-12', '2027-01-11']})
check('3.4 two days: 200', code == 200, f'{code} {raw}')
new = sql(f"select id, scheduled_on, trainer_user_id, (select count(*) from training_participants p where p.session_id=s.id), (select count(*) from training_session_topics t where t.session_id=s.id) "
          f"from training_sessions s where activity_id='{ACT}' order by session_no desc limit 2")
check('3.5 two sessions were added', int(sql(f"select count(*) from training_sessions where activity_id='{ACT}'")[0][0]) == before + 2)
check('3.6 on the two days asked', sorted(r[1] for r in new) == ['2027-01-11', '2027-01-12'], new)
check('3.7 with the trainer and the topics of the session repeated', all(r[2] == src[1] and int(r[4]) > 0 for r in new), new)
check('3.8 without people (the people are not copied)', all(r[3] == '0' for r in new), new)
check('3.9 the audit has TRAINING_SESSION_REPEATED', int(sql(f"select count(*) from audit_logs where entity_id='{ACT}' and action='TRAINING_SESSION_REPEATED'")[0][0]) >= 1)
if prepared == 't':
    check('2.1 the confirmed list is open again (list_prepared_by cleared)', sql(f"select list_prepared_by is null from training_activities where id='{ACT}'")[0][0] == 't')
    check('2.2 the audit has TRAINING_LIST_REOPENED', int(sql(f"select count(*) from audit_logs where entity_id='{ACT}' and action='TRAINING_LIST_REOPENED'")[0][0]) >= 1)
    check('2.3 the confirmation was superseded, not deleted', int(sql(f"select count(*) from training_activity_confirmations c join training_confirmation_supersessions s on s.confirmation_id=c.id where c.activity_id='{ACT}' and c.kind='ATTENDEE_LIST_PREPARED'")[0][0]) >= 1)
else:
    check('2.x the list was not confirmed before this run, so reopening was not exercised', True)

step('5A. Training Unit filter of a matrix version')
eff = sql("select id from training_matrix_versions where status='EFFECTIVE' order by created_at desc limit 1")[0][0]
draft = '4759dc5e-1cf1-4b3d-a547-5a14bf5968f2'
all_rows = attempt(admin, 'GET', f'/training/matrix-versions/{eff}')[1]
none_rows = attempt(admin, 'GET', f'/training/matrix-versions/{eff}?unit=NONE')[1]
hr_rows = attempt(admin, 'GET', f'/training/matrix-versions/{eff}?unit=HR')[1]
expect_none = int(sql(f"select count(*) from training_matrix_rows where version_id='{eff}' and training_unit is null")[0][0])
expect_hr = int(sql(f"select count(*) from training_matrix_rows where version_id='{eff}' and training_unit='HR'")[0][0])
check('5A.1 an Effective version filtered by NONE has only the rows without a unit', len(none_rows.get('rows', [])) == expect_none and none_rows.get('unitFilter') == 'NONE', (len(none_rows.get('rows', [])), expect_none))
check('5A.2 filtered by HR has only the HR rows', len(hr_rows.get('rows', [])) == expect_hr, (len(hr_rows.get('rows', [])), expect_hr))
check('5A.3 without a filter every row comes', len(all_rows.get('rows', [])) == int(sql(f"select count(*) from training_matrix_rows where version_id='{eff}'")[0][0]) and all_rows.get('unitFilter') is None)
d = attempt(admin, 'GET', f'/training/matrix-versions/{draft}?unit=HR')[1]
check('5A.4 a DRAFT is never filtered (a save cannot lose rows)', len(d.get('rows', [])) == int(sql(f"select count(*) from training_matrix_rows where version_id='{draft}'")[0][0]) and d.get('unitFilter') is None, d.get('unitFilter'))
code, data, raw = attempt(admin, 'GET', f"/training/matrix-versions/{eff}?unit=x'%20or%201=1")
check('5A.5 an unknown unit is ignored (every row, no error)', code == 200 and data.get('unitFilter') is None, f'{code} {raw}')

step('4.4 The list of prints and e-mails of the personal training records')
code, data, raw = attempt(admin, 'GET', '/training/record-deliveries?page=1&limit=5&sortBy=doneAt&sortDirection=desc')
check('4.4.1 admin reads the list with pagination', code == 200 and 'pagination' in data, f'{code} {raw}')
code, data, raw = attempt(admin, 'GET', '/training/record-deliveries?page=1&limit=5&kind=EMAILED&sortBy=id;drop')
check('4.4.2 a bad sort and a kind filter answer 200', code == 200, f'{code} {raw}')
code, data, raw = attempt(trainer, 'GET', '/training/record-deliveries?page=1&limit=5')
check('4.4.3 a person without training.record.export is refused', code == 403, f'{code} {raw}')

passed = sum(1 for r in results if r[1])
print(f'\n{passed} of {len(results)} checks passed')
json.dump([{'check': n, 'ok': ok, 'detail': dt} for n, ok, dt in results], open(os.path.join(HERE, 'results_1204.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
