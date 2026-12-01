"""DEV only (2026-12-01): the two-answer impact assessment (SOP.0003 5.3.1) and the list of people, on the real screens, with screenshots.
A new document "RUN30B ..." is created by API (owner and only department: Quality Assurance, whose head is admin); then the browser (admin) assesses it.
DEVPW comes from the environment, never written. Records are titled RUN30B and nothing is deleted.
Run:  DEVPW=... python ui_impact_flow.py <output folder> [stage]      stage: 1 = open the dialog and the answers, 2 = also sign and open the list of people (creates the signed assessment)"""
import os, re, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql   # noqa: E402
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; STAGE = int(sys.argv[2]) if len(sys.argv) > 2 else 1
os.makedirs(OUT, exist_ok=True)
PW = os.environ["DEVPW"]; B = "http://localhost:3000"
stamp = time.strftime('%H%M%S')

if os.environ.get("DOCNUM"):
    number = os.environ["DOCNUM"]          # a document of an earlier run of this script
else:
    admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
    qa_dept = sql("select id from departments where name = 'Quality Assurance'")[0][0]
    body = {'documentName': f'RUN30B impact {stamp}', 'documentType': 'Standard Operating Procedure', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance', 'author': admin.user['id'],
            'language': 'English', 'description': 'RUN30B impact assessment screens', 'isTemplate': False, 'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']],
            'relatedDocumentIds': [], 'correlatedDocumentIds': [], 'distributionDepartmentIds': [qa_dept]}
    doc = admin.call('POST', '/documents', body)
    number, did = doc['documentNumber'], doc['id']
print("document", number)


def go(p, path, wait=6000):
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", path)
    p.wait_for_timeout(wait)
    c = p.get_by_role("button", name="Tiếp tục làm việc")
    if c.count():
        c.first.click(); p.wait_for_timeout(1200)


def shot(p, name):
    p.screenshot(path=f"{OUT}/{name}.png"); print("shot", name)


with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1500, "height": 1100})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    print("after login:", p.url)
    go(p, "/training-management/document-impact-assessment")
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill(number); p.wait_for_timeout(4000)
    shot(p, "60-list-with-new-document")
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    shot(p, "61-row-menu")
    p.get_by_text(re.compile(r"^(Assess Impact|Đánh giá tác động)$")).last.click(force=True); p.wait_for_timeout(3500)
    d = p.get_by_role("dialog")
    shot(p, "62-dialog-start")
    d.get_by_role("radio").nth(0).click(force=True); p.wait_for_timeout(3500)
    shot(p, "63-training-needed-table-10-rows")
    d.locator("thead").get_by_role("checkbox").first.click(force=True); p.wait_for_timeout(5000)
    shot(p, "64-select-all-across-pages")
    d.get_by_role("radio").nth(1).click(force=True); p.wait_for_timeout(2500)
    shot(p, "65-no-training-basis-field")
    if STAGE >= 2:
        d.get_by_role("radio").nth(0).click(force=True); p.wait_for_timeout(1500)
        d.get_by_role("button", name=re.compile("Clear|Bỏ chọn|Xóa")).first.click(); p.wait_for_timeout(800)
        d.locator("tbody").get_by_role("checkbox").nth(0).click(force=True)
        d.locator("tbody").get_by_role("checkbox").nth(1).click(force=True); p.wait_for_timeout(800)
        shot(p, "66-two-positions-chosen")
        d.get_by_role("button").last.click(); p.wait_for_timeout(2500)   # Continue
        shot(p, "67-signature")
        p.locator("textarea:visible").last.fill("RUN30B test of the impact assessment screens")
        p.get_by_placeholder("Enter your username").fill("admin")
        p.get_by_placeholder("Enter your password").fill(PW); p.wait_for_timeout(500)
        p.get_by_role("button", name=re.compile("Sign & Confirm")).click(); p.wait_for_timeout(8000)
        shot(p, "68-list-of-people")
        p.get_by_role("button", name=re.compile("Add People")).first.click(); p.wait_for_timeout(3500)
        shot(p, "69-add-people")
    br.close()
