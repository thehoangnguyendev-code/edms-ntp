"""Step 11 (screen): Online Records is in the sidebar under Document Control and opens from there."""
from ui import *   # noqa: F401,F403
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

who = sql("select u.username, bool_or(p.code like 'documents.online_record.%') from app_users u left join user_permission_sets s on s.user_id=u.id left join permission_set_items i on i.permission_set_id=s.permission_set_id left join permissions p on p.id=i.permission_id where u.username in ('admin','approver.test1','dco.test1') group by 1") if False else None
with Browser() as b:
    for user in ('admin', 'approver.test1'):
        p = b.login(user)
        b.open(p, '/dashboard', 9000)
        p.get_by_text('Kiểm soát Tài liệu').first.click(); p.wait_for_timeout(1500)
        item = p.get_by_text(re.compile('^Hồ sơ Trực tuyến$', re.I)).locator('visible=true')
        print(user, 'menu items', item.count(), (lib31.U(user).user or {}).get('username') if False else '')
        if user == 'admin':
            check('admin sees the menu item', item.count() == 1)
            item.first.click(); p.wait_for_timeout(6000)
            check('it opens the list', p.get_by_text('APD.2375-R01').count() >= 1, p.url)
            shot(p, '42-menu-ho-so-truc-tuyen')
    summary(b)
