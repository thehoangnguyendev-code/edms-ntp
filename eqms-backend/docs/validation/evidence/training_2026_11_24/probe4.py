from lib24 import *
S = load()
aid = S['t2c']['aid']
a = get(aid)
print(a['status'], {k: v for k, v in a['capabilities'].items() if v is True})
print('planSessions', a['capabilities'].get('planSessions'), 'edit', a['capabilities'].get('edit'))
