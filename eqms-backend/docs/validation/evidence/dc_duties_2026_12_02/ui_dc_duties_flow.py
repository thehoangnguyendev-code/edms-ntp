"""Isolated clone only (2026-12-02): screenshots of DC-DUTY-REMINDERS and the links back from the training (DEC-DC-2026-12-02-01). The clone is a copy of DEV on :5100 / :3112.
One login (admin). DEVPW is the throwaway password of the clone.   Run:  DEVPW=... python ui_dc_duties_flow.py <output folder>"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding='utf-8')
OUT = sys.argv[1]; PW = os.environ['DEVPW']; B = 'http://localhost:3112'
os.makedirs(OUT, exist_ok=True)
results = []
S = json.load(open(os.path.join(HERE, 'ui_state.json')))


def check(label, ok):
    print(('PASS ' if ok else 'FAIL ') + label); results.append(ok)


def shot(p, name): p.screenshot(path=f'{OUT}/{name}.png'); print('shot', name)


def go(p, path, wait=6500):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path); p.wait_for_timeout(wait)


def login(p, user):
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    p.locator('input').nth(0).press_sequentially(user, delay=30)
    p.locator('input[type=password]').press_sequentially(PW, delay=20); p.keyboard.press('Enter'); p.wait_for_timeout(9000)
    if p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I)).count(): p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I)).first.click(); p.wait_for_timeout(1500)


def tab(p, *names):
    p.get_by_role('tab', name=re.compile(r'^(' + '|'.join(names) + r')', re.I)).first.click(); p.wait_for_timeout(1800)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_page(viewport={'width': 1600, 'height': 1000}); login(p, 'admin')
    # ------------------------------------------------------------------ Document Properties: the new tab
    go(p, '/documents/administration/properties')
    shot(p, '400-document-properties-first-tab')
    tab(p, 'Duty Reminders', 'Nhắc việc định kỳ')
    p.wait_for_timeout(1500)
    shot(p, '401-duty-reminders-tab-defaults')
    check('the three duties are on the tab', p.get_by_text(re.compile(r'Document review plan|Kế hoạch rà soát tài liệu')).count() > 0 and p.get_by_text(re.compile(r'Controlled Copies|bản sao có kiểm soát', re.I)).count() > 0)
    check('who receives each duty is shown', p.get_by_text(re.compile(r'Who receives it|Người nhận')).count() >= 3)
    first = p.get_by_role('spinbutton').first
    first.fill('60')
    unit = p.get_by_role('combobox').first
    unit.click(); p.wait_for_timeout(600)
    p.get_by_role('option', name=re.compile(r'^(Days|Ngày)$')).first.click(); p.wait_for_timeout(600)
    shot(p, '402-duty-reminder-60-days-not-saved')
    check('the tab is marked as not saved', p.get_by_role('tab', name=re.compile(r'Duty Reminders|Nhắc việc định kỳ')).get_by_role('img').count() > 0)
    p.get_by_role('button', name=re.compile(r'^(Save|Lưu)$')).first.click(); p.wait_for_timeout(1200)
    shot(p, '403-save-confirmation')
    p.get_by_role('dialog').get_by_role('button', name=re.compile(r'^(Save|Lưu)$')).click(); p.wait_for_timeout(3500)
    shot(p, '404-saved-next-notice-counted-from-last')
    check('saved: the value stays 60', p.get_by_role('spinbutton').first.input_value() == '60')
    # ------------------------------------------------------------------ the overdue review modal
    go(p, f"/documents/{S['overdueDocument']}", 9000)
    shot(p, '405-overdue-review-modal-on-open')
    check('the overdue warning shows when the document opens', p.get_by_text(re.compile(r'Periodic Review Overdue|Đã quá hạn rà soát định kỳ')).count() > 0)
    p.get_by_role('button', name=re.compile(r'^OK$')).click(); p.wait_for_timeout(1000)
    shot(p, '406-modal-closed-document-still-readable')
    check('the person closes it and reads on', p.get_by_text(re.compile(r'Periodic Review Overdue|Đã quá hạn rà soát định kỳ')).count() == 0)
    go(p, f"/documents/{S['currentDocument']}", 8000)
    shot(p, '407-document-not-overdue-no-modal')
    check('a document that is not overdue shows no warning', p.get_by_text(re.compile(r'Periodic Review Overdue|Đã quá hạn rà soát định kỳ')).count() == 0)
    # ------------------------------------------------------------------ the training: the way back to the departments
    go(p, f"/training-management/activities/{S['activity']}", 9000)
    p.get_by_text(re.compile(r'Departments of the Distribution List|Các bộ phận trong Danh sách Phân phối')).first.scroll_into_view_if_needed(); p.wait_for_timeout(1200)
    shot(p, '408-training-activity-departments-panel')
    check('the departments of the document are listed', p.get_by_text(re.compile(r'Departments of the Distribution List|Các bộ phận trong Danh sách Phân phối')).count() > 0)
    check('with a link to open each one', p.get_by_role('button', name=re.compile(r'^(Open|Mở)$')).count() >= 1)
    p.get_by_role('button', name=re.compile(r'^(Open|Mở)$')).first.click(); p.wait_for_timeout(6000)
    shot(p, '409-opens-the-impact-assessment-detail')
    check('the link opens the Document Impact Assessment detail', '/document-impact-assessment/' in p.url)
    # ------------------------------------------------------------------ the reports: the three lists
    go(p, '/report/templates')
    shot(p, '410-report-templates-the-three-lists')
    check('the three SOP lists are in the report templates', p.get_by_text(re.compile(r'Effective Document List')).count() > 0 and p.get_by_text(re.compile(r'Document Review Plan')).count() > 0 and p.get_by_text(re.compile(r'All Controlled Copies')).count() > 0)
    # ------------------------------------------------------------------ the same screens in Vietnamese
    p.get_by_text('Tiếng Việt', exact=True).first.click(); p.wait_for_timeout(2500)
    go(p, '/documents/administration/properties', 7000)
    tab(p, 'Nhắc việc định kỳ'); p.wait_for_timeout(1500)
    shot(p, '411-vi-duty-reminders-tab')
    check('Vietnamese: the tab and its texts are translated', p.get_by_text('Kế hoạch rà soát tài liệu').count() > 0 and p.get_by_text('Người nhận').count() >= 3)
    go(p, f"/documents/{S['overdueDocument']}", 9000)
    shot(p, '412-vi-overdue-review-modal')
    check('Vietnamese: the overdue warning is translated', p.get_by_text('Đã quá hạn rà soát định kỳ').count() > 0)
    p.get_by_role('button', name=re.compile(r'^OK$')).click(); p.wait_for_timeout(800)
    go(p, f"/training-management/activities/{S['activity']}", 9000)
    p.get_by_text('Các bộ phận trong Danh sách Phân phối').first.scroll_into_view_if_needed(); p.wait_for_timeout(1200)
    shot(p, '413-vi-training-activity-departments-panel')
    check('Vietnamese: the departments panel is translated', p.get_by_text('Các bộ phận trong Danh sách Phân phối').count() > 0)
    br.close()
print('\nALL PASS' if all(results) else '\nSOME FAILED')
