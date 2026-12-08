"""Chain step 2b: in the editor the DCO clicks in each signature cell and chooses Insert Signature Box (four times)."""
from chain_common import *
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f"/documents/online-records/{S['recordId']}/edit", 4000)
    frame = p.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000); p.wait_for_timeout(14000)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); p.wait_for_timeout(800)
    for n, x in enumerate((457, 700, 942, 1185), start=1):
        p.mouse.click(x, 895); p.wait_for_timeout(700)
        button(p, 'Chèn Ô ký').click(); p.wait_for_timeout(2500)
        if n == 1: snap(p, '06-chen-o-ky-thu-nhat')
    snap(p, '07-bon-o-ky-da-chen')
    p.wait_for_timeout(6000)
    boxes = lib31.U('dco.test1').call('GET', f"/online-records/versions/{S['setupVersionId']}/boxes")
    print(boxes)
    check('the system sees four boxes numbered 1 to 4 and nothing else changed', boxes['boxes'] == [1, 2, 3, 4] and boxes['problem'] == '', boxes)
    summary(b)
