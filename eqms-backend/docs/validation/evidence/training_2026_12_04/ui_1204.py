"""DEV only (2026-12-04): screenshots of the Training work of 2026-12-04 on the deployed build. One login per person (uat31.head.qc, uat31.s1.pass1, admin).
Nothing is saved: dialogs are opened and closed with Escape. DEVPW from the environment, never written."""
import os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'screens'); os.makedirs(OUT, exist_ok=True)
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
ACT = '52037b57-179f-49eb-aa2a-acfb65da407e'          # TRN/QC/26-172 (three sessions after the live run)
FLOW_ACT = 'f3044d1b-f184-4155-ad42-e2bf0e0c1240'     # TRN/QA/26-2021, uat31.s1.pass1 teaches it
EFFECTIVE = sys.argv[1]


def shot(p, name):
    p.screenshot(path=os.path.join(OUT, name + '.png')); print('shot', name, flush=True)


def login(br, user):
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill(user); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    vi = p.get_by_text('Tiếng Việt')
    if vi.count(): vi.first.click(); p.wait_for_timeout(1500)
    return p


def go(p, path, wait=7000):
    p.goto(B + path, wait_until='domcontentloaded'); p.wait_for_timeout(wait)


def click(p, pattern, role='button'):
    el = p.get_by_role(role, name=re.compile(pattern, re.I))
    if not el.count():
        print('not found', pattern); return False
    el.first.click(); p.wait_for_timeout(2000); return True


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)

    # organizer: sessions, repeat dialog
    p = login(br, 'uat31.head.qc')
    go(p, f'/training-management/activities/{ACT}/edit')
    p.get_by_text(re.compile(r'^(Sessions|Buổi đào tạo)$')).first.scroll_into_view_if_needed(); p.wait_for_timeout(800)
    shot(p, '720-vi-sessions-after-repeat')
    callout = p.get_by_text(re.compile(r'Giảng viên chưa đủ điều kiện'))
    if callout.count():
        callout.first.scroll_into_view_if_needed(); p.wait_for_timeout(800); shot(p, '723-vi-trainer-not-qualified-callout')
    else:
        print('not found trainer callout')
    if click(p, r'Repeat on other days|Lặp vào ngày khác'):
        shot(p, '721-vi-repeat-dialog')
        p.keyboard.press('Escape'); p.wait_for_timeout(600)
    if click(p, r'^(Add session|Thêm buổi)'):
        shot(p, '722-vi-add-session-note-list-reopened-or-not')
        p.keyboard.press('Escape'); p.wait_for_timeout(600)
    p.context.close()

    # trainer without the view permission: opens the activity they teach
    p = login(br, 'uat31.s1.pass1')
    go(p, f'/training-management/activities/{FLOW_ACT}')
    shot(p, '730-vi-trainer-without-view-permission-opens-own-activity')
    go(p, f'/training-management/activities/{ACT}')
    shot(p, '731-vi-same-person-other-activity-refused')
    p.context.close()

    # admin: record deliveries tab, training properties, matrix filter
    p = login(br, 'admin')
    go(p, '/training-management/record-exports?tab=deliveries')
    shot(p, '740-vi-record-exports-prints-and-emails')
    go(p, '/settings/administration/training/properties')
    tab = p.get_by_text(re.compile(r'^(Records Retention|Lưu giữ bản ghi)$'))
    if tab.count():
        tab.first.click(); p.wait_for_timeout(2500); shot(p, '741-vi-training-properties-personal-records')
    else:
        print('not found Records Retention tab')
    go(p, f'/training-management/matrix/{EFFECTIVE}')
    shot(p, '742-vi-matrix-training-unit-filter')
    if click(p, r'Đơn vị đào tạo|Training Unit'):
        shot(p, '743-vi-matrix-training-unit-filter-open')
    p.context.close(); br.close()
