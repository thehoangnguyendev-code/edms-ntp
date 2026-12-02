"""DEV: one batch of 2 copies, distributed as a batch (runs the distribution worker) to see which clock the worker writes into the timestamp-without-zone columns. DEVPW from environment."""
import os, sys, time, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, sign, attempt
dco, usera = U('dco.test1'), U('user.a.test')
did, rid = sql("select document_id, revision_id from controlled_copies where document_number='SOP.7219' order by created_at desc limit 1")[0]
a = usera.user['id']
body = {'documentId': did, 'sourceRevisionId': rid, 'documentNumber': 'SOP.7219', 'purpose': 'RUN-TZ batch', 'reason': 'RUN-TZ batch', 'copies': 2, 'quantity': 2, 'distributionMode': 'INTERNAL', 'distributionScope': 'INTERNAL',
        'usagePurpose': 'READ_AND_COMPLY', 'recipients': [{'recipientType': 'USER', 'recipientUserId': a, 'quantity': 2}], 'recipientIds': [a], 'signatureToken': sign(dco)}
c, d, t = attempt(dco, 'POST', '/controlled-copies', body)
print(c, {k: d.get(k) for k in ('id', 'batchId', 'distributionBatchId', 'controlledCopyNumber')}, t[:150] if c != 200 else '')
bid = d.get('batchId') or d.get('distributionBatchId')
print('batch', bid)
now = datetime.datetime.now(datetime.timezone.utc)
c, d, t = attempt(dco, 'POST', f'/controlled-copies/batches/{bid}/distribute', {'signatureToken': sign(dco), 'comment': 'RUN-TZ batch', 'distributedTo': usera.user['fullName'], 'distributedAt': datetime.datetime.now().astimezone().isoformat(timespec='seconds')})
print('distribute', c, t[:200])
time.sleep(25)
print('utc now', now)
print(sql("select created_at, started_at, completed_at from controlled_copy_distribution_jobs order by created_at desc limit 1"))
print(sql("select processing_started_at, completed_at from controlled_copy_distribution_job_items order by completed_at desc nulls last limit 2"))
