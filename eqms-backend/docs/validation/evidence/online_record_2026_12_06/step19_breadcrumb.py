"""Step 19: the last item of the breadcrumb is the title of the page."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    b.open(p, f"/documents/online-records/{STATE['recordId']}", 9000)
    title = p.get_by_role('heading', level=1).first.inner_text().strip()
    crumb = p.locator('[aria-current="page"]').first.inner_text().strip()
    print(repr(title), repr(crumb))
    check('the breadcrumb ends with the title of the page', title == crumb, (title, crumb))
    shot(p, '54-breadcrumb-khop-tieu-de')
    summary(b)
