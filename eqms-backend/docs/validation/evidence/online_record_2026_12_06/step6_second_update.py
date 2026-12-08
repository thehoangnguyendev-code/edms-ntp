"""Step 6 (screen): a second update, typed only after the editor finished loading; the approver sees the marked changes and approves; the saved file is read back."""
from ui import *   # noqa: F401,F403
import io, zipfile
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql

api, qa = lib31.U('admin'), lib31.U('approver.test1')
RID = STATE['recordId']; PATH = f'/documents/online-records/{RID}'
NOTE = ' Kiểm tra đánh dấu lúc ' + __import__('time').strftime('%d/%m/%Y %H:%M') + '.'


def loaded(p):
    frame = p.frame_locator('iframe[name="frameEditor"]'); frame.locator('#editor_sdk').wait_for(timeout=90000)
    p.wait_for_timeout(3000)
    frame.get_by_text('Loading document').first.wait_for(state='hidden', timeout=120000); p.wait_for_timeout(6000)
    return frame


with Browser() as b:
    p = b.login('admin'); b.open(p, PATH, 9000)
    button(p, 'Mở để Cập nhật').click(); frame = loaded(p)
    got = frame.get_by_text('Got it', exact=True)
    if got.count(): got.first.click(); p.wait_for_timeout(800)
    box = p.locator('iframe[name="frameEditor"]').bounding_box()
    p.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] * 0.8); p.wait_for_timeout(1000)
    p.keyboard.press('Control+End'); p.wait_for_timeout(500); p.keyboard.type(NOTE, delay=60); p.wait_for_timeout(5000)
    shot(p, '24-cap-nhat-lan-hai-go-ghi-chu')
    button(p, 'Gửi Phê duyệt').click(); p.wait_for_timeout(1000)
    d = p.get_by_role('dialog').locator('visible=true').last
    d.locator('textarea').fill('Biên bản rà soát danh mục'); d.get_by_role('button', name=re.compile('Tiếp tục (đến|để) Ký', re.I)).click(); p.wait_for_timeout(1500)
    sign(p, 'admin', 'Ghi nhận rà soát định kỳ'); p.wait_for_timeout(25000)
    w = api.call('GET', f'/online-records/{RID}')['workingVersion']
    check('submitted', w and w['status'] == 'PENDING_APPROVAL', w)

    from lib31 import U
    path = sql(f"select stored_path from online_record_versions where id='{w['id']}'")[0][0]
    check('the stored file is in the forms domain', '/forms/online-records/' in path, path)
    cfg = qa.call('GET', f"/online-records/versions/{w['id']}/view-config")
    import urllib.request
    data = urllib.request.urlopen(re.sub(r'^https?://[^/]+', 'http://127.0.0.1:5000', cfg['document']['url']), timeout=60).read()
    text = re.sub(r'<[^>]+>', '', zipfile.ZipFile(io.BytesIO(data)).read('word/document.xml').decode())
    check('the submitted file holds what was typed, and the earlier rows', NOTE in text and 'CS-003' in text and 'CS-001' in text, text[-200:])

    a = b.login('approver.test1'); b.open(a, PATH, 9000)
    button(a, 'Xem Thay đổi').click(); loaded(a); a.wait_for_timeout(5000); shot(a, '25-xem-thay-doi-danh-dau')
    button(a, 'Phê duyệt Cập nhật').click(); a.wait_for_timeout(1200)
    sign(a, 'approver.test1', 'Đã đối chiếu'); a.wait_for_timeout(9000)
    done = api.call('GET', f'/online-records/{RID}')
    check('approved as the new current version', done['workingVersion'] is None and done['currentVersion']['id'] == w['id'], done['currentVersion'])
    b.open(p, PATH, 6000); loaded(p); shot(p, '26-phien-ban-moi-da-phe-duyet')
    summary(b)
