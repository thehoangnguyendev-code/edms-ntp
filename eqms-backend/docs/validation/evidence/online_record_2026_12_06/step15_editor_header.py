"""Step 15: the header of the editor tab: logo in the middle on a wide screen, two lines on a phone."""
from ui import *   # noqa: F401,F403
with Browser() as b:
    p = b.login('admin')
    for name, size in (('wide', {'width': 1600, 'height': 700}), ('phone', {'width': 390, 'height': 760})):
        p.set_viewport_size(size)
        b.open(p, f"/documents/online-records/{STATE['recordId']}/edit", 14000)
        header = p.locator('header').first
        box = header.bounding_box()
        logo = header.locator('img').first
        lb = logo.bounding_box()
        print(name, 'header', box, 'logo', lb)
        if name == 'wide': check('the logo is in the middle of the header', abs((lb['x'] + lb['width'] / 2) - size['width'] / 2) < 40, lb)
        else: check('on a phone the header is two short lines, nothing cut', box['height'] < 100 and all(bb['x'] + bb['width'] <= size['width'] for bb in [header.get_by_role('button').last.bounding_box()]), box)
        shot(p, f'49-editor-header-{name}')
    summary(b)
