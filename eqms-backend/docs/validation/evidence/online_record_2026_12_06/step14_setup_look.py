"""Step 14: looks at the setup tab (shared radio cards and checkbox) on a draft; nothing is saved."""
from ui import *   # noqa: F401,F403
from lib31 import sql
did = sql("select d.id from documents d where d.document_number='SOP.10609'")[0][0]
with Browser() as b:
    p = b.login('admin')
    b.open(p, f'/documents/{did}', 9000)
    p.get_by_role('tab', name=re.compile('Cách sử dụng tài liệu', re.I)).click(); p.wait_for_timeout(3000)
    p.get_by_text('Một hồ sơ duy nhất', exact=True).click(); p.wait_for_timeout(1200)
    shot(p, '48-tab-cach-su-dung-radio-dung-chung')
    summary(b)
