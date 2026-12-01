"""DEV only (2026-11-29): the effective date of a revision whose training Document Control completed (SOP.0001 5.3.3). Uses the revision that e2e_distribution.py left in Ready for Publishing."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt
import lib31
lib31.RESULTS = os.path.join(HERE, 'results_effective_date.json')
from flows31 import publish_revision
admin = U('admin')
st = json.load(open(os.path.join(HERE, 'state_d.json')))
rid = st['revisionB']
cfg = admin.call('GET', '/settings/system/document-properties')
sop = dict(cfg, effectiveDateBasisTrainingRequired='AFTER_TRAINING', effectiveDateBasisTrainingNotRequired='AFTER_APPROVAL', effectiveDateOffsetDaysTrainingRequired=0, effectiveDateOffsetDaysTrainingNotRequired=0)
code, data, text = attempt(admin, 'PUT', '/settings/system/document-properties', sop)
check('1 the rules of SOP.0001 5.3.3 are set (with training: completion date; without: approval date; no days added)', code == 200, (code, text[:200]))
before = sql(f"select status_code, training_completion_date from document_revisions where id = '{rid}'")[0]
check('2 the revision is Ready for Publishing with the completion date Document Control confirmed', before[0] == 'READY_FOR_PUBLISHING' and before[1], before)
status, problems = publish_revision(rid)
after = sql(f"select status_code, effective_date, training_completion_date from document_revisions where id = '{rid}'")[0]
check('3 it is published', after[0] == 'EFFECTIVE', (status, problems, after))
check('4 its effective date is the training completion date', after[0] == 'EFFECTIVE' and after[1] == after[2], after)
lib31.finish('e2e_effective_date')
