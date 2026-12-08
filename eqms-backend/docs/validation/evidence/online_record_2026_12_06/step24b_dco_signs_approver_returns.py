"""Chain step 3b: the second signer (dco.test1) sees the whole file with the first stamp and signs; the third (approver.test1) sends it back: the stamps become boxes again."""
from chain_common import *
api = lib31.U('dco.test1'); qa = lib31.U('approver.test1')
RID = S['recordId']


def to_end(p):
    """Show the signature table: the viewer is scrolled to the end of the file."""
    box = p.locator('iframe[name="frameViewer"], iframe[name="frameEditor"], iframe').first
    p.wait_for_timeout(2000)
    return box


with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f'/documents/online-records/{RID}', 9000)
    d = api.call('GET', f'/online-records/{RID}')
    check('the second signer is offered Sign and Send Back, not Submit', d['capabilities']['sign'] and d['capabilities']['reject'] and not d['capabilities']['submit'] and not d['capabilities']['edit'], d['capabilities'])
    p.wait_for_timeout(20000)
    snap(p, '17-nguoi-ky-thu-hai-xem-ban-de-nghi')
    check('the buttons are Sign and Send Back', button(p, 'Ký').count() == 1 and button(p, 'Trả lại').count() == 1)
    button(p, 'Ký').click(); p.wait_for_timeout(1200)
    sign(p, 'dco.test1', 'Người ký thứ hai'); p.wait_for_timeout(9000)
    d = api.call('GET', f'/online-records/{RID}')
    check('signed: the third signer is next', [s['stepNo'] for s in d['workingVersion']['signatures']] == [1, 2] and d['chain']['nextStepNo'] == 3, d['workingVersion']['signatures'])
    p.get_by_role('tab', name=re.compile('Chữ ký', re.I)).click(); p.wait_for_timeout(2500); snap(p, '18-tab-chu-ky-sau-khi-ky-thu-hai')

    q = b.login('approver.test1')
    b.open(q, f'/documents/online-records/{RID}', 9000)
    check('the third signer sees Sign now; the second one no longer does', api.call('GET', f'/online-records/{RID}')['capabilities']['sign'] is False and qa.call('GET', f'/online-records/{RID}')['capabilities']['sign'] is True)
    q.wait_for_timeout(15000); snap(q, '19-nguoi-ky-thu-ba-thay-ca-hai-chu-ky')
    button(q, 'Trả lại').click(); q.wait_for_timeout(1200)
    sign(q, 'approver.test1', 'Thiếu số hiệu thiết bị của EQMS'); q.wait_for_timeout(9000)
    d = api.call('GET', f'/online-records/{RID}')
    w = d['workingVersion']
    check('sent back: editable again, the signatures of this round are gone, the reason is kept', w['status'] == 'EDITING' and w['signatures'] == [] and 'số hiệu' in (w['rejectReason'] or ''), w)
    q.get_by_role('tab', name=re.compile('Thông Tin Chung', re.I)).click(); q.wait_for_timeout(1500); snap(q, '20-da-tra-lai')
    summary(b)
