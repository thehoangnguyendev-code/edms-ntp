from lib24 import *
S = load()
aid = S['t5']['aid']
for u in ('uat31.s2.qa.pass', 'uat31.s2.qa.fail', 'uat31.s2.qa.absent', 'uat31.s1.pass1', 'admin'):
    c = U(u)
    code, d, t = attempt(c, 'GET', f'/training/activities/{aid}')
    me = c.call('GET', '/auth/me') if False else None
    perms = sql(f"select string_agg(distinct p.code, ',') from app_users u join user_access_profiles uap on uap.user_id = u.id join access_profile_permissions app on app.access_profile_id = uap.access_profile_id join permissions p on p.id = app.permission_id where u.username = '{u}' and p.code like 'training.%'")
    print(u, code, (t[:90] if code != 200 else 'OK'), perms[:1])
