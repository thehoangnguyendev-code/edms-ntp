"""Shows what the report preview prints for the same moments the database stores (UTC). Usage: DEVPW=... python tz_probe.py"""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql
admin = U('admin')
def preview(code, fields, filters=None, sort=None, page=1):
    crit = {'version': admin.call('GET', f'/reports/templates/{code}/configuration').get('approvedVersion') or 1, 'fields': fields, 'filters': filters or {}, 'sortBy': sort or fields[0], 'direction': 'desc'}
    c, p = admin.call('POST', f'/reports/templates/{code}/preview?page={page}', crit, raw=True)
    return c, (json.loads(p)['rows'] if c == 200 else p[:300].decode())
if __name__ == '__main__':
    print(preview('RPT.0020', ['fullName', 'status', 'username', 'lastLoginAt', 'createdAt'], sort='lastLoginAt'))
    print(sql("select username, last_login_at from app_users where last_login_at is not null order by last_login_at desc limit 3"))
