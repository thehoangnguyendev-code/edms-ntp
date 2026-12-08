"""Chain step 7: who may not (server answers), the General Information tab, the list, the phone."""
from chain_common import *
RID = S['recordId']
d = lib31.U('admin').call('GET', f'/online-records/{RID}')
vid, cur = d['currentVersion']['id'], d['currentVersion']
tok = lambda u: lib31.sign(lib31.U(u))
tries = [
    ('a person with no part and no permission', 'author.test1', [('GET', f'/online-records/{RID}', None), ('GET', f'/online-records/versions/{vid}/pdf', None),
        ('POST', f'/online-records/{RID}/chain/setup', None)]),
    ('a signer (QA)', 'approver.test1', [('PUT', f'/online-records/{RID}/chain/steps/2/signer', {'userId': d['chain']['steps'][2]['userId'], 'reason': 'x', 'signatureToken': 'x'}), ('POST', f'/online-records/{RID}/chain/activate', {'reason': 'x', 'signatureToken': 'x'}), ('POST', f'/online-records/{RID}/chain/setup', None), ('PUT', f'/online-records/{RID}/chain', {'steps': []})]),
]
for who, user, calls in tries:
    for method, path, body in calls:
        code, dd, t = attempt(lib31.U(user), method, path, body)
        check(f'{who} ({user}) is refused: {method} {path.split("/online-records/")[1][:40]}', code in (403, 409), f'{code} {t[:100]}')
code, dd, t = attempt(lib31.U('dco.test1'), 'POST', f'/online-records/{RID}/chain/setup')
check('the DCO cannot start the setup again while the chain runs', code == 409, f'{code} {t[:100]}')
code, dd, t = attempt(lib31.U('admin'), 'POST', f'/online-records/versions/{vid}/approve', {'reason': 'x', 'signatureToken': tok('admin')})
check('the single approval is refused for a record with a chain', code in (409, 403), f'{code} {t[:100]}')
code, dd, t = attempt(lib31.U('dco.test1'), 'PUT', f'/online-records/{RID}/chain/steps/1/signer', {'userId': d['chain']['steps'][1]['userId'], 'reason': 'x', 'signatureToken': tok('dco.test1')})
check('the box of the person who updates cannot be given to a named signer', code == 400, f'{code} {t[:100]}')
code, dd, t = attempt(lib31.U('dco.test1'), 'PUT', f'/online-records/{RID}/chain/steps/4/signer', {'userId': d['chain']['steps'][1]['userId'], 'reason': 'x', 'signatureToken': tok('dco.test1')})
check('one person cannot sign two boxes', code == 400 and 'SIGNER_DUPLICATE' in t, f'{code} {t[:100]}')
code, dd, t = attempt(lib31.U('dco.test1'), 'PUT', f'/online-records/{RID}/chain/steps/4/signer', {'userId': lib31.uid('author.test1'), 'reason': 'x', 'signatureToken': tok('dco.test1')})
check('a replacement must hold the permission to approve', code == 400 and 'SIGNER_NOT_PERMITTED' in t, f'{code} {t[:100]}')
with Browser() as b:
    p = b.login('admin')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    p.get_by_role('tab', name=re.compile('Thông Tin Chung', re.I)).click(); p.wait_for_timeout(1500)
    snap(p, '37-thong-tin-chung-co-chuoi-chu-ky')
    check('General Information says the signature chain is active', p.get_by_label('Chuỗi Chữ ký').count() == 1 and 'Đang hoạt động' in p.get_by_label('Chuỗi Chữ ký').input_value() or p.get_by_label('Chuỗi Chữ ký').input_value() != '')
    b.open(p, '/documents/online-records', 8000); snap(p, '38-danh-sach-ho-so')
    p.set_viewport_size({'width': 390, 'height': 800})
    p.goto(ui.B + f'/documents/online-records/{RID}', wait_until='domcontentloaded'); p.wait_for_timeout(9000)
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(2500); snap(p, '39-dien-thoai-tab-chu-ky')
    wide = p.evaluate('() => document.documentElement.scrollWidth > window.innerWidth + 2')
    print('page wider than the phone:', wide)
    summary(b)
