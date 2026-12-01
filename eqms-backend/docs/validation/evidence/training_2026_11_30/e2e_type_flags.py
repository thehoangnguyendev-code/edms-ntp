"""DEV only (2026-11-30): the Document Type skips stages (Skip Review / Skip Approval / Skip Training). Every case: REC first, then the 8 combinations on test types
TF<r><a><t> (1 = the stage is skipped). For each: the document is made, the revision goes through, the stepper draws only the stages that exist, nothing of training is made when it is skipped.
Password from DEVPW (never written). Records are titled "RUN30 TF". Nothing is deleted. Run:  DEVPW=... python e2e_type_flags.py [REC|all]"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, mini_docx, DOCX, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_type_flags.json')
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
stamp = time.strftime('%H%M%S')
QA_DEPT = sql("select id from departments where name='Quality Assurance'")[0][0]
ONLY = sys.argv[1] if len(sys.argv) > 1 else 'all'


def status(rid):
    return sql(f"select status_code from document_revisions where id='{rid}'")[0][0]


def make_type(r, a, t):
    short = f"TF{int(r)}{int(a)}{int(t)}"
    rows = sql(f"select id from document_types where short_code='{short}'")
    body = {'name': f'RUN30 TF skip review={r} approval={a} training={t}', 'shortCode': short, 'currentSequence': 0, 'description': 'RUN30 test type', 'isActive': True,
            'skipReview': bool(r), 'skipApproval': bool(a), 'skipTraining': bool(t)}
    if rows:
        code, d, text = attempt(admin, 'PUT', f'/documents/administration/document-types/{rows[0][0]}', body)
    else:
        code, d, text = attempt(admin, 'POST', '/documents/administration/document-types', body)
    return short, code, text


def assess(line_id):
    return attempt(admin, 'POST', f'/training/impact-lines/{line_id}/assessment', {'outcome': 'NO_TRAINING_IMPACT', 'reason': 'RUN30', 'positionIds': [], 'signatureToken': sign(admin)})


def run_case(label, type_name, short, r, a, t):
    step(f'{label}: type {short} skips review={r} approval={a} training={t}')
    row = sql(f"select skip_review, skip_approval, skip_training from document_types where short_code='{short}'")[0]
    check(f'{label} 0 the type holds the three flags', row == [('t' if r else 'f'), ('t' if a else 'f'), ('t' if t else 'f')], row)
    reviewers = [] if r else [dco.user['id']]
    approvers = [] if a else [qa.user['id']]
    body = {'documentName': f'RUN30 TF {label} {stamp}', 'documentType': type_name, 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance', 'author': admin.user['id'], 'language': 'English',
            'description': 'RUN30 TF', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': reviewers, 'approverUserIds': approvers, 'relatedDocumentIds': [], 'correlatedDocumentIds': [],
            'distributionDepartmentIds': []}
    code, doc, text = attempt(admin, 'POST', '/documents', body)
    check(f'{label} 1 the document is made without the skipped people', code in (200, 201), (code, text[:300]))
    if code not in (200, 201):
        return
    did, num = doc['id'], doc['documentNumber']
    if not a:
        nobody = dict(body, approverUserIds=[], documentName=body['documentName'] + ' no approver')
        c2, d2, t2 = attempt(admin, 'POST', '/documents', nobody)
        if c2 in (200, 201):
            c3, d3, t3 = attempt(admin, 'POST', f"/documents/{d2['id']}/revisions", {})
            check(f'{label} 1b without an Approver the revision cannot be made (the approval is not skipped)', c3 == 409 and 'APPROVER_REQUIRED' in t3, (c3, t3[:200]))
    code, rev, text = attempt(admin, 'POST', f'/documents/{did}/revisions', {})
    check(f'{label} 2 the revision is made', code in (200, 201), (code, text[:300]))
    if code not in (200, 201):
        return
    rid = rev['id']
    admin.upload(f'/revisions/{rid}/upload', 'file', 'run30-tf.docx', mini_docx(f'RUN30 TF {label}', ('Purpose', 'Scope', 'Procedure')), DOCX)
    lines = admin.call('GET', f'/training/document-impact-assessments?limit=50&search={num}&departmentId={QA_DEPT}')['data']
    if t:
        check(f'{label} 3 no assessment line is made (training skipped)', len(lines) == 0, len(lines))
    else:
        check(f'{label} 3 the department of the document has a line to assess', len(lines) == 1, len(lines))
    code, d, text = attempt(admin, 'POST', f'/revisions/{rid}/submit-review', {'signatureToken': sign(admin), 'comment': 'RUN30', 'reason': 'RUN30'})
    after = status(rid)
    if not t and a and r and after == 'DRAFT':
        check(f'{label} 4a the submit is refused until the department has assessed (review and approval skipped, training not)', code == 409, (code, text[:200]))
        c, d, tt = assess(lines[0]['id'])
        check(f'{label} 4b the head assesses: no impact', c == 200, (c, tt[:200]))
        code, d, text = attempt(admin, 'POST', f'/revisions/{rid}/submit-review', {'signatureToken': sign(admin), 'comment': 'RUN30', 'reason': 'RUN30'})
        after = status(rid)
    check(f'{label} 4 the submit is accepted', code == 200, (code, text[:300]))
    expected = 'PENDING_REVIEW' if not r else ('PENDING_APPROVAL' if not a else 'READY_FOR_PUBLISHING')
    check(f'{label} 5 after the submit the revision is {expected}', after == expected, after)
    if not r and after == 'PENDING_REVIEW':
        if not t and a:
            c, d, tt = assess(lines[0]['id'])
            check(f'{label} 6a the head assesses before the last signature (approval skipped, training not)', c == 200, (c, tt[:200]))
        code, d, text = attempt(dco, 'POST', f'/revisions/{rid}/review/complete', {'signatureToken': sign(dco), 'comment': 'RUN30', 'reason': 'RUN30'})
        after = status(rid)
        want = 'PENDING_APPROVAL' if not a else 'READY_FOR_PUBLISHING'
        check(f'{label} 6 the reviewer signs and the revision is {want}', code == 200 and after == want, (code, text[:200], after))
    if not a and after == 'PENDING_APPROVAL':
        if not t:
            code, d, text = attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': sign(qa), 'comment': 'RUN30', 'reason': 'RUN30'})
            check(f'{label} 7a the approval waits for the assessment (training not skipped)', code == 409, (code, text[:200]))
            c, d2, tt = assess(lines[0]['id'])
            check(f'{label} 7b the head assesses', c == 200, (c, tt[:200]))
        code, d, text = attempt(qa, 'POST', f'/revisions/{rid}/approve/complete', {'signatureToken': sign(qa), 'comment': 'RUN30', 'reason': 'RUN30'})
        after = status(rid)
        check(f'{label} 7 the approver signs and the revision is Ready for Publishing', code == 200 and after == 'READY_FOR_PUBLISHING', (code, text[:200], after))
    check(f'{label} 8 the revision ends at Ready for Publishing', status(rid) == 'READY_FOR_PUBLISHING', status(rid))
    acts = sql(f"select count(*) from training_activities a join document_revisions r on r.training_activity_id = a.id where r.id='{rid}'")[0][0]
    check(f'{label} 9 no training activity was made (nothing needs training)', acts == '0', acts)
    detail = admin.call('GET', f'/revisions/{rid}')
    wf = detail.get('workflow') or detail.get('workflowProgress') or detail.get('workflowSteps') or {}
    codes = [s_.get('code') for s_ in wf.get('steps', [])] if isinstance(wf, dict) else []
    absent = (['PENDING_REVIEW'] if r else []) + (['PENDING_APPROVAL'] if a else []) + (['PENDING_TRAINING'] if t else [])
    check(f'{label} 10 the stepper has no stage that is skipped ({absent or "none skipped"})', bool(codes) and all(c_ not in codes for c_ in absent), (codes, list(detail.keys())[-4:]))
    present = [c_ for c_ in ('PENDING_REVIEW', 'PENDING_APPROVAL') if c_ not in absent]
    check(f'{label} 11 the stages that are not skipped are drawn', all(c_ in codes for c_ in present), codes)
    # the publication itself (Publishing Workspace) is the same for every type and is not part of this change


if ONLY in ('REC', 'all'):
    run_case('REC', 'Record', 'REC', 1, 1, 1)
if ONLY == 'all':
    for r in (0, 1):
        for a in (0, 1):
            for t in (0, 1):
                short, code, text = make_type(r, a, t)
                check(f'type {short} is saved', code in (200, 201), (code, text[:300]))
                run_case(short, f'RUN30 TF skip review={r} approval={a} training={t}', short, r, a, t)
finish('type_flags')
