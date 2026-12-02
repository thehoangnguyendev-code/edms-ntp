"""DEV only (2026-12-02): Controlled Copy case for the Document Control lists: request -> print -> distribute (stamp + print date on the file) -> recall with date; lost copy -> replace (once only).
Then the All Controlled Copies template (RPT.0042) must show these copies with status and recall date. Password from DEVPW (never written). Run:  DEVPW=... python e2e_cc_case.py <out folder>"""
import os, sys, io, json, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_cc_case.json')
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
dco, admin, usera = U('dco.test1'), U('admin'), U('user.a.test')
doc = sql("select document_id, revision_id from controlled_copies where document_number='SOP.7219' order by created_at desc limit 1")[0]
did, rid = doc[0], doc[1]
print('document', did, 'revision', rid)
a = usera.user['id']
now = lambda: datetime.datetime.now().astimezone().isoformat(timespec='seconds')


def request(tag, n=1):
    body = {'documentId': did, 'sourceRevisionId': rid, 'documentNumber': 'SOP.7219', 'purpose': tag, 'reason': tag, 'copies': n, 'quantity': n, 'distributionMode': 'INTERNAL', 'distributionScope': 'INTERNAL',
            'usagePurpose': 'READ_AND_COMPLY', 'recipients': [{'recipientType': 'USER', 'recipientUserId': a, 'quantity': n}], 'recipientIds': [a], 'signatureToken': sign(dco)}
    return attempt(dco, 'POST', '/controlled-copies', body)


def text_of(pdf):
    try:
        from pypdf import PdfReader
        return '\n'.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(pdf)).pages)
    except Exception as e:
        return 'ERR ' + str(e)


step('1. request, print, distribute')
c, d, t = request('RUN-DC1202 copy A')
check('1.1 the copy is requested', c == 200 and d.get('id'), (c, t))
A = d.get('id'); print('copy A', A, d.get('controlledCopyNumber'), d.get('status'))
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{A}/print', {'printedBy': dco.user['fullName'], 'printedAt': now(), 'signatureToken': sign(dco)})
check('1.2 the copy is marked as printed', c == 200, (c, t))
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{A}/distribute', {'signatureToken': sign(dco), 'comment': 'RUN-DC1202 handed over', 'distributedTo': usera.user['fullName'], 'distributedAt': now()})
check('1.3 the copy is distributed', c == 200, (c, t))
row = sql(f"select status, marking_applied, print_count, printed_at, distributed_at, recalled_at from controlled_copies where id='{A}'")[0]
print('   row', row)
check('1.4 the status is Distributed and the print and distribution dates are set', row[0].upper() == 'DISTRIBUTED' and row[3] and row[4], row)

step('2. the file carries the stamp and the date')
code, raw = usera.call('GET', f'/controlled-copies/{A}/document', None, raw=True)
print('   download', code, len(raw) if raw else 0)
if code == 200 and raw[:4] == b'%PDF':
    open(os.path.join(OUT, 'controlled-copy-A.pdf'), 'wb').write(raw)
    tx = text_of(raw)
    print('   text sample:', ' | '.join(tx.split('\n')[:6])[:300])
    check('2.1 the stamp CONTROLLED COPY is on the file', 'CONTROLLED COPY' in tx.upper(), tx[:300])
    check('2.2 the document number is on the file', 'SOP.7219' in tx, tx[:300])
else:
    check('2.1 the file can be downloaded by the recipient', False, (code, raw[:200] if raw else ''))

step('3. recall with a date')
recall_date = datetime.date.today().isoformat()
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{A}/recall', {'recalledBy': dco.user['fullName'], 'recallReason': 'RUN-DC1202 recall', 'recallDate': recall_date, 'comment': 'RUN-DC1202 recall', 'signatureToken': sign(dco)})
check('3.1 the copy is recalled', c == 200, (c, t))
row = sql(f"select status, recalled_at, recall_reason, obsolete_reason from controlled_copies where id='{A}'")[0]
print('   row', row)
check('3.2 the copy is Obsoleted and the recall date is stored', row[0].upper().startswith('OBSOLETE') and row[1], row)
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{A}/recall', {'recallReason': 'again', 'recallDate': recall_date, 'signatureToken': sign(dco)})
check('3.3 a second recall is refused', c in (400, 403, 404, 409), (c, t))
c, d, t = attempt(usera, 'POST', f'/controlled-copies/{A}/recall', {'recallReason': 'x', 'signatureToken': sign(usera)})
check('3.4 a person without the permission cannot recall', c in (400, 403, 404), (c, t))

step('4. a lost copy is replaced, once only')
c, d, t = request('RUN-DC1202 copy B')
B = d.get('id'); check('4.1 copy B is requested', c == 200 and B, (c, t))
attempt(dco, 'POST', f'/controlled-copies/{B}/print', {'printedBy': dco.user['fullName'], 'printedAt': now(), 'signatureToken': sign(dco)})
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{B}/distribute', {'signatureToken': sign(dco), 'comment': 'RUN-DC1202 handed over', 'distributedTo': usera.user['fullName'], 'distributedAt': now()})
check('4.2 copy B is distributed', c == 200, (c, t))
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{B}/destroy', {'destroyedBy': dco.user['fullName'], 'destroyReason': 'RUN-DC1202 lost by the recipient', 'destroyedAt': datetime.date.today().isoformat(), 'destructionType': 'Lost', 'signatureToken': sign(dco)})
check('4.3 copy B is reported lost', c == 200, (c, t))
row = sql(f"select status, obsolete_reason from controlled_copies where id='{B}'")[0]
check('4.4 copy B is Obsoleted with the reason LOST', row[0].upper().startswith('OBSOLETE') and row[1].upper() == 'LOST', row)
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{B}/replace', {'reason': 'RUN-DC1202 replacement', 'signatureToken': sign(dco)})
check('4.5 a replacement is issued', c == 200, (c, t))
c, d, t = attempt(dco, 'POST', f'/controlled-copies/{B}/replace', {'reason': 'twice', 'signatureToken': sign(dco)})
check('4.6 a second replacement is refused', c in (400, 409), (c, t))
rep = sql(f"select count(*) from controlled_copies where replaced_controlled_copy_id='{B}'")[0][0]
check('4.7 exactly one replacement exists', rep == '1', rep)
c, d, t = attempt(admin, 'POST', f'/controlled-copies/{A}/replace', {'reason': 'x', 'signatureToken': sign(admin)})
check('4.8 a recalled (not lost) copy cannot be replaced', c in (400, 403, 409), (c, t))

step('5. the All Controlled Copies report lists them')
T = json.load(open(os.path.join(HERE, '..', 'dc_duties_2026_12_02', 'files_dev', 'templates.json')))['copies']
crit = {'version': admin.call('GET', f'/reports/templates/{T}/configuration').get('approvedVersion') or 1,
        'fields': ['copyNumber', 'documentNumber', 'revisionNumber', 'status', 'purpose', 'recipient', 'distributedAt', 'expiryDate', 'recalledAt'], 'filters': {}, 'sortBy': 'copyNumber', 'direction': 'desc'}
c, payload = admin.call('POST', f'/reports/templates/{T}/preview?page=1', crit, raw=True)
pv = json.loads(payload) if c == 200 else {}
rows = pv.get('rows', [])
print('   header', rows[:1])
for r in rows[1:8]:
    print('  ', r)
check('5.1 the report answers', c == 200 and rows, (c, payload[:200]))
check('5.2 a recalled copy of SOP.7219 is in the report with a recall date', any(('SOP.7219' in str(r[1])) and r[-1] for r in rows[1:]), rows[:4])
json.dump({'A': A, 'B': B, 'rows': rows[:12]}, open(os.path.join(OUT, 'cc_case_state.json'), 'w'), ensure_ascii=False, indent=1)
finish('cc_case')
