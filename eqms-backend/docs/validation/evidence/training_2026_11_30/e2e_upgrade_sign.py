"""DEV only (2026-11-30): saving the next-revision configuration ("Edit Revision for Upgrade") needs the electronic signature of the person who saves it;
only after the signature is the Author told to upload the revision. Password from DEVPW (never written). Nothing is deleted. Run:  DEVPW=... python e2e_upgrade_sign.py"""
import os, sys, json, urllib.parse, urllib.request, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, sign, attempt, finish   # noqa: E402
import lib31   # noqa: E402
lib31.RESULTS = os.path.join(HERE, 'results_upgrade_sign.json')
dco = U('dco.test1')
DOC = sys.argv[1] if len(sys.argv) > 1 else 'SOP.7219'
did, review_date, author = sql(f"select d.id, d.review_date, (select email from app_users u where u.id = d.author_user_id) from documents d where d.document_number='{DOC}'")[0]
MAILHOG = 'http://localhost:8025'


def mails(addr):
    d = json.load(urllib.request.urlopen(f'{MAILHOG}/api/v2/search?kind=to&query={urllib.parse.quote(addr)}&limit=200'))
    return d.get('total', len(d.get('items', [])))


def configured():
    return sql(f"select next_revision_configured_at is not null from documents where id='{did}'")[0][0]


step('Document ' + DOC)
if configured() == 't':
    sql(f"update documents set next_revision_configured_at = null where id='{did}'") if False else None
base = {'reviewDate': review_date or '2030-01-01'}
before_mail = mails(author)
code, d, text = attempt(dco, 'PUT', f'/documents/{did}/active-workflow-configuration', dict(base))
check('1 without a signature the save is refused', code == 400 and 'ignature' in text, (code, text[:300]))
check('1b nothing was confirmed', configured() == 'f', configured())
code, d, text = attempt(dco, 'PUT', f'/documents/{did}/active-workflow-configuration', dict(base, signatureToken=sign(dco)))
check('2 a signature without a reason is refused', code == 400 and 'eason' in text, (code, text[:300]))
code, d, text = attempt(dco, 'PUT', f'/documents/{did}/active-workflow-configuration', dict(base, signatureToken='not-a-token', reason='RUN30'))
check('3 a wrong token is refused', code in (400, 401, 403, 409), (code, text[:300]))
check('3b still nothing confirmed', configured() == 'f', configured())
code, d, text = attempt(dco, 'PUT', f'/documents/{did}/active-workflow-configuration', dict(base, signatureToken=sign(dco), reason='RUN30 configuration confirmed'))
check('4 signed save is accepted', code == 200, (code, text[:400]))
check('4b the configuration is now confirmed (Upload Revision opens for the Author)', configured() == 't', configured())
sig = sql(f"select meaning, reason, full_name from electronic_signatures where entity_id='{did}' and meaning='NEXT_REVISION_CONFIGURED' order by signed_at desc limit 1")
check('5 the signature is recorded with the meaning Next Revision Configured', len(sig) == 1 and 'RUN30' in sig[0][1], sig)
aud = sql(f"select action, signature_id is not null from audit_logs where entity_id='{did}' and action='UPDATE_WORKFLOW_CONFIGURATION' order by created_at desc limit 1")
check('6 the Audit Trail row carries the signature', aud and aud[0][1] == 't', aud)
time.sleep(8)
check('7 the Author was told (one more e-mail)', mails(author) > before_mail, (before_mail, mails(author)))
code, d, text = attempt(dco, 'PUT', f'/documents/{did}/active-workflow-configuration', dict(base, signatureToken=sign(dco), reason='RUN30 again'))
check('8 saving again with a new signature is accepted too', code == 200, (code, text[:300]))
finish('upgrade_sign')
