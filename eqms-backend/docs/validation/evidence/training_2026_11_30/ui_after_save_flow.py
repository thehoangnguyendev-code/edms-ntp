"""DEV only (2026-12-01): what the screen does after Save on "Training is needed": the dialog of the people, and what the list of the Document Impact Assessment shows afterwards.
A new document "RUN30C ..." is created by API (owner Quality Assurance). DEVPW from the environment, never written.   Run:  DEVPW=... python ui_after_save_flow.py <output folder>"""
import os, re, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql   # noqa: E402
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
qa_dept = sql("select id from departments where name = 'Quality Assurance'")[0][0]
doc = admin.call('POST', '/documents', {'documentName': f'RUN30C after save {time.strftime("%H%M%S")}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
    'author': admin.user['id'], 'language': 'English', 'description': 'RUN30C', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
    'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [qa_dept]})
NUM = doc['documentNumber']; print("document", NUM)


def shot(p, name):
    p.screenshot(path=f"{OUT}/{name}.png"); print("shot", name)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1600, "height": 1000})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/training-management/document-impact-assessment")
    p.wait_for_timeout(7000)
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(NUM); p.wait_for_timeout(4000)
    shot(p, "100-list-before")
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    p.get_by_text(re.compile(r"^(Assess Impact|Đánh giá tác động)$")).last.click(force=True); p.wait_for_timeout(3500)
    d = p.get_by_role("dialog")
    d.get_by_role("radio").nth(0).click(force=True); p.wait_for_timeout(3500)
    d.locator("tbody").get_by_role("checkbox").nth(1).click(force=True); p.wait_for_timeout(800)
    shot(p, "101-dialog-before-save")
    d.get_by_role("button").last.click(); p.wait_for_timeout(6000)       # Save
    shot(p, "102-right-after-save")
    print("dialogs open:", p.get_by_role("dialog").count(), "| titles:", [t for t in p.locator("[role=dialog] h2, [role=dialog] h3, [role=dialog] [class*=title]").all_inner_texts()][:3])
    br.close()
