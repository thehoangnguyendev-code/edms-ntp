"""Step 17: the two menus are told apart: Online Records (living records) and Scanned Records (scans of returned paper copies)."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    b.open(p, '/documents/records', 9000)
    check('the old Records screen is titled Scanned Records', p.get_by_role('heading', name=re.compile('Hồ sơ Bản quét')).count() >= 1)
    p.get_by_text('Kiểm soát Tài liệu').first.click(); p.wait_for_timeout(1200)
    if p.get_by_text('Hồ sơ Trực tuyến', exact=True).locator('visible=true').count() == 0: p.get_by_text('Kiểm soát Tài liệu').first.click(); p.wait_for_timeout(1200)
    check('both menus are in the sidebar with their own names', p.get_by_text('Hồ sơ Bản quét', exact=True).locator('visible=true').count() >= 1 and p.get_by_text('Hồ sơ Trực tuyến', exact=True).locator('visible=true').count() == 1)
    shot(p, '52-hai-menu-ho-so')
    b.open(p, f"/documents/{STATE['documentId']}", 9000)
    check('the tab of the document is Scanned Records', p.get_by_role('tab', name=re.compile('Hồ Sơ Bản Quét', re.I)).count() == 1)
    summary(b)
