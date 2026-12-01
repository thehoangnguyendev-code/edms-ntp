"""DEV only (2026-11-29): screenshots of the send-from time (Notification Administration): the column and the filter of the list, the field on the e-mail screen, and the notifications that have none.
DEVPW from the environment."""
import os, re
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens')
BASE = 'http://localhost:3000'
PW = os.environ['DEVPW']


def login(browser, username):
    pg = browser.new_context(viewport={'width': 1700, 'height': 1000}).new_page()
    pg.set_default_timeout(25000)
    pg.goto(BASE + '/login', wait_until='domcontentloaded')
    pg.fill('input[name=username]', username); pg.fill('input[name=password]', PW)
    pg.get_by_role('button', name='Sign In').click(); pg.wait_for_timeout(6000)
    for word in ('English', 'Tiếng Anh'):
        if pg.get_by_text(word, exact=True).count():
            pg.get_by_text(word, exact=True).first.click(); pg.wait_for_timeout(1500); break
    return pg


def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


def delivery_tab(pg, url, field=True):
    pg.goto(BASE + url, wait_until='domcontentloaded'); pg.wait_for_timeout(6000)
    try:
        pg.get_by_role('tab', name='Delivery').click(); pg.wait_for_timeout(2000)
        if field:
            pg.get_by_text('Send email from').first.scroll_into_view_if_needed(timeout=8000)
    except Exception as e:
        print('tab/field', url, str(e)[:80])


with sync_playwright() as p:
    br = p.chromium.launch(channel='msedge', headless=True)
    pg = login(br, 'admin')

    # the list: the column, then the filter
    pg.goto(BASE + '/settings/notifications', wait_until='domcontentloaded'); pg.wait_for_timeout(5000)
    pg.locator('input[placeholder^="Name, code"]:visible').first.fill('periodic review'); pg.wait_for_timeout(3500)
    shot(pg, 'F01-notification-administration-send-time-column')
    pg.locator('input[placeholder^="Name, code"]:visible').first.fill(''); pg.wait_for_timeout(2500)
    try:
        label = pg.locator('label:has-text("Send Time")').first
        label.scroll_into_view_if_needed(timeout=5000)
        label.locator('xpath=..').get_by_role('button').first.click(); pg.wait_for_timeout(800)
        pg.get_by_text('A time is set', exact=True).first.click(); pg.wait_for_timeout(3500)
    except Exception as e:
        print('filter', str(e)[:120])
    shot(pg, 'F05-filter-send-time-a-time-is-set')

    # the e-mail screens
    delivery_tab(pg, '/settings/notifications/events/document.periodic_review_due/email')
    shot(pg, 'F02-email-delivery-send-from-time')
    delivery_tab(pg, '/settings/notifications/events/document.expired/email')
    shot(pg, 'F06-any-email-notification-has-send-time-document-expired')
    delivery_tab(pg, '/settings/notifications/events/security.mfa_login_code/email', field=False)
    shot(pg, 'F07-account-email-has-no-send-time')
    delivery_tab(pg, '/settings/notifications/events/document.periodic_review_due', field=False)
    shot(pg, 'F03-in-app-screen-has-no-send-time')
    br.close()
