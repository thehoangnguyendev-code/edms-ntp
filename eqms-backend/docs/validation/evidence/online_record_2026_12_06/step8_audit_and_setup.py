"""Step 8: the Audit Trail of the submission holds old and new values; the setup panel of a draft document offers "Additions only" (looked at, not saved)."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

RID = STATE['recordId']
tables = [r[0] for r in sql("select table_name from information_schema.columns where column_name='audit_log_id'")]
print('audit change tables', tables)
col = sql(f"select string_agg(column_name, ',') from information_schema.columns where table_name='{tables[0]}'")[0][0]
print(col)
rows = sql(f"select c.* from {tables[0]} c join audit_logs a on a.id=c.audit_log_id where a.entity_id='{RID}' and a.action_type='ONLINE_RECORD_SUBMITTED' and a.created_at > now() - interval '30 minutes'")
for r in rows: print(r)
check('the Audit Trail holds one line for each change with old and new value', sum(any('(changed' in str(x) or '(removed' in str(x) or '(added' in str(x) for x in r) for r in rows) == 3, len(rows))
draft = sql("select d.id, d.document_number from documents d where exists (select 1 from document_revisions r where r.document_id=d.id and r.status_code='DRAFT') and not exists (select 1 from online_record_settings s where s.document_id=d.id) order by d.created_at desc limit 1")[0]
with Browser() as b:
    p = b.login('admin')
    b.open(p, f'/documents/{draft[0]}', 10000)
    panel = p.locator('section[aria-label="Cách sử dụng tài liệu"]'); panel.wait_for()
    print(panel.inner_text()); panel.locator('input[type=radio]').nth(1).check(); p.wait_for_timeout(800)
    check('additions only is offered', panel.get_by_text('Chỉ được thêm', exact=True).count() == 1, panel.inner_text())
    panel.get_by_text('Chỉ được thêm', exact=True).click(); panel.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    shot(p, '35-thiet-lap-chi-duoc-them')
    summary(b)
