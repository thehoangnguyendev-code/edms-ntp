"""DEV only (2026-12-01): the row-menu item "Send the List of People" must appear ONLY after the impact was assessed as "Training is needed".
Creates a new document by API, reads the row menu before/after the assessment. DEVPW from the environment, never written.
Run:  DEVPW=... python ui_send_list_menu.py <output folder>"""
import os, re, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql   # noqa: E402
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
os.makedirs(OUT, exist_ok=True)
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
qa_dept = sql("select id from departments where name = 'Quality Assurance'")[0][0]
doc = admin.call('POST', '/documents', {'documentName': f'RUN30D send list {time.strftime("%H%M%S")}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
    'author': admin.user['id'], 'language': 'English', 'description': 'RUN30D', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
    'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [qa_dept]})
NUM = doc['documentNumber']; print("document", NUM)
SEND = re.compile(r"(Send the List of People|Gửi danh sách người)", re.I)


def menu_items(p, tag):
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    items = []
    if p.get_by_text(re.compile(r"(Assess Impact|Đánh giá tác động|Assess Again|Đánh giá lại)")).count(): items.append("assess")
    if p.get_by_text(SEND).count(): items.append("<<SEND ITEM VISIBLE>>")
    p.screenshot(path=f"{OUT}/{tag}.png"); print(tag, "->", items)
    p.keyboard.press("Escape"); p.wait_for_timeout(500)
    return items


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/training-management/document-impact-assessment")
    p.wait_for_timeout(7000)
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(NUM); p.wait_for_timeout(4000)
    before = menu_items(p, "200-menu-before-assessment")
    # assess: Training is needed + one work position, then Save
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    p.get_by_text(re.compile(r"^(Assess Impact|Đánh giá tác động)$")).last.click(force=True); p.wait_for_timeout(3500)
    d = p.get_by_role("dialog")
    d.get_by_role("radio").nth(0).click(force=True); p.wait_for_timeout(3500)
    d.locator("tbody").get_by_role("checkbox").nth(1).click(force=True); p.wait_for_timeout(800)
    d.get_by_role("button").last.click(); p.wait_for_timeout(6000)       # Save
    if p.get_by_role("dialog").count(): p.keyboard.press("Escape"); p.wait_for_timeout(1000)
    p.reload(wait_until="domcontentloaded"); p.wait_for_timeout(7000)
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(NUM); p.wait_for_timeout(4000)
    after = menu_items(p, "201-menu-after-training-needed")
    br.close()
b = ("<<SEND ITEM VISIBLE>>" in before); a = ("<<SEND ITEM VISIBLE>>" in after)
print("PASS before: no 'Send the List' item" if not b else "FAIL before: item shown too early")
print("PASS after: 'Send the List' item shown" if a else "FAIL after: item missing")
print("db outcome:", sql(f"select * from training_impact_assessments limit 0") if False else "")
