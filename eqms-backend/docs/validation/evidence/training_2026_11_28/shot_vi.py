"""DEV only: the Document Impact Assessment screen in Vietnamese on a wide window, so that the column Việc cần làm is visible. The password comes from DEVPW."""
import os, sys
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens')
with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = br.new_context(viewport={'width': 2200, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto('http://localhost:3000/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', 'admin')
    pg.fill('input[name=password]', os.environ['DEVPW'])
    pg.get_by_role('button', name='Sign In').click()
    pg.wait_for_timeout(6000)
    pg.get_by_text('Tiếng Việt').first.click()
    pg.wait_for_timeout(1500)
    pg.goto('http://localhost:3000/training-management/document-impact-assessment', wait_until='domcontentloaded')
    pg.wait_for_timeout(6000)
    t = pg.locator('body').inner_text()
    for word in ('Việc cần làm', 'Chờ tôi', 'Đánh giá tác động', 'Cập nhật ma trận', 'Chờ bộ phận đánh giá', 'Đã triển khai trước khi đánh giá'):
        print(word, '->', t.count(word))
    pg.screenshot(path=os.path.join(OUT, 'impact-admin-vi-wide.png'))
    br.close()
