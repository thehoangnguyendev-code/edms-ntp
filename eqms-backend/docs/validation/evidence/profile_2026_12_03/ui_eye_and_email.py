"""DEV only (2026-12-03): the eye (mark as read) of the Notifications list no longer spins for ever; the e-mail status of Personal Information.
dco.test1, one login. The eye marks one unread notification of dco.test1 read (the action under test). DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(3000)
    p.locator('input[name=username]').fill('dco.test1'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    p.goto(B + '/notifications', wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    eyes = p.get_by_role('button', name=re.compile('^(Mark as read|Đánh dấu đã đọc)$'))
    print('unread lines with an eye:', eyes.count())
    if eyes.count():
        row = eyes.first.locator('xpath=ancestor::*[contains(@class,"group")][1]')
        row.hover(); eyes.first.click(force=True)
        p.wait_for_timeout(5000)
        print('spinner still showing 5 s later:', p.locator('main [role="status"]').count())
        p.screenshot(path=os.path.join(OUT, '730-notifications-after-eye.png'))
    p.goto(B + '/profile', wait_until='domcontentloaded'); p.wait_for_timeout(5000)
    print('e-mail status:', p.locator('text=/^(Verified|Not verified|Đã xác minh|Chưa xác minh)$/').all_inner_texts())
    p.screenshot(path=os.path.join(OUT, '731-profile-email-status.png'))
    br.close()
