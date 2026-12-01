"""DEV only (2026-11-30): the training unit of the initial training (SOP.0003 5.1): the departments of HR and QA in Training Properties, and the unit of a row of the Training Matrix.
Password from DEVPW (never written). Run:  DEVPW=... python e2e_units.py"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_units.json')
admin = U('admin')

step('1. Training Properties: the departments that teach')
st = admin.call('GET', '/training/settings')
check('1.1 the two departments are read (HR and QA were chosen from the department names)', bool(st.get('hrDepartmentId')) and bool(st.get('qaDepartmentId')), (st.get('hrDepartmentId'), st.get('qaDepartmentId')))
qc = sql("select id from departments where name='Quality Control'")[0][0]
hr0, qa0 = st.get('hrDepartmentId'), st.get('qaDepartmentId')
code, d, text = attempt(admin, 'PUT', '/training/settings', {'version': st['version'], 'hrDepartmentId': qc, 'qaDepartmentId': qa0, 'unitDepartmentsSent': True, 'reason': 'RUN30 units test'})
check('1.2 HR is changed to another department', code == 200 and d.get('hrDepartmentId') == qc, (code, text[:200]))
code, d2, text = attempt(admin, 'PUT', '/training/settings', {'version': d['version'], 'hrDepartmentId': '00000000-0000-0000-0000-000000000001', 'qaDepartmentId': qa0, 'unitDepartmentsSent': True})
check('1.3 an unknown department is refused', code == 400, (code, text[:200]))
code, d3, text = attempt(admin, 'PUT', '/training/settings', {'version': d['version'], 'passPercent': d['passPercent']})
check('1.4 a save that does not send the departments leaves them as they are', code in (200, 409) and (code == 409 or d3.get('hrDepartmentId') == qc), (code, text[:200]))
cur = admin.call('GET', '/training/settings')
code, d4, text = attempt(admin, 'PUT', '/training/settings', {'version': cur['version'], 'hrDepartmentId': hr0, 'qaDepartmentId': qa0, 'unitDepartmentsSent': True, 'reason': 'RUN30 units test: back'})
check('1.5 HR is put back', code == 200 and d4.get('hrDepartmentId') == hr0, (code, text[:200]))
aud = sql("select count(*) from audit_logs where entity_type='TRAINING_SETTINGS' and comment like '%HR%' and created_at > now() - interval '10 minutes'")
check('1.6 the change is in the Audit Trail', aud and aud[0][0] != '0', aud)

step('2. the Training Matrix: the unit of a row')
mid = sql("select m.id from training_matrices m join departments d on d.id = m.department_id where d.name = 'Quality Control' limit 1")[0][0]
draft = sql(f"select id from training_matrix_versions where matrix_id = '{mid}' and status = 'DRAFT' limit 1")
if not draft:
    attempt(admin, 'POST', f'/training/matrices/{mid}/upgrade', {})
    draft = sql(f"select id from training_matrix_versions where matrix_id = '{mid}' and status = 'DRAFT' limit 1")
check('2.0 a draft version of the matrix exists', bool(draft), draft)
if draft:
    vid = draft[0][0]
    v = admin.call('GET', f'/training/matrix-versions/{vid}')
    rows = [{'group': r['rowGroup'], 'topicText': r.get('topicText'), 'documentId': r.get('documentId'), 'annualRequired': r['annualRequired'], 'note': r.get('note'), 'positionIds': r['positionIds'],
             'allEmployees': bool(r.get('allEmployees')), 'locked': bool(r.get('locked')), 'gmp': bool(r.get('gmp')), 'trainingUnit': r.get('trainingUnit')} for r in v['rows']]
    check('2.1 the version has rows', len(rows) > 0, len(rows))
    if rows:
        bad = [dict(r) for r in rows]; bad[0]['trainingUnit'] = 'XX'
        code, d, text = attempt(admin, 'PUT', f'/training/matrix-versions/{vid}', {'version': v['version'], 'changeReason': 'RUN30 unit', 'rows': bad})
        check('2.2 an unknown unit is refused', code == 400, (code, text[:200]))
        v = admin.call('GET', f'/training/matrix-versions/{vid}')
        for unit in ('HR', 'QA', 'RELATED', None):
            rows[0]['trainingUnit'] = unit
            code, d, text = attempt(admin, 'PUT', f'/training/matrix-versions/{vid}', {'version': v['version'], 'changeReason': 'RUN30 unit', 'rows': rows})
            v = admin.call('GET', f'/training/matrix-versions/{vid}')
            check(f'2.3 the unit {unit} is saved and read back', code == 200 and v['rows'][0].get('trainingUnit') == unit, (code, text[:200], v['rows'][0].get('trainingUnit')))
finish('units')
