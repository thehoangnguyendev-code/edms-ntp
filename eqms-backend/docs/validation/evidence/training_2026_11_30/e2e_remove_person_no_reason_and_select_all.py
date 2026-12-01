"""DEV only (2026-12-01): (1) taking a person off the list of the people to be trained needs no reason (SOP.10602, the RUN30B test document); (2) the header box of the picker ticks everybody that matches, on all the pages.
DEVPW from the environment, never written.   Run:  DEVPW=... python e2e_remove_person_no_reason_and_select_all.py <output folder>"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
from lib31 import U, sql, check, step, attempt   # noqa: E402
from playwright.sync_api import sync_playwright   # noqa: E402
sys.stdout.reconfigure(encoding="utf-8")
OUT = sys.argv[1]; PW = os.environ["DEVPW"]; B = "http://localhost:3000"
admin = U('admin')
line = sql("select dd.id from document_distribution dd join documents d on d.id = dd.document_id where d.document_number = 'SOP.10602' limit 1")[0][0]
step('taking a person off needs no reason')
l = admin.call('GET', f'/training/impact-lines/{line}/required-people')
check('the list has people and can be edited', l.get('canEdit') and len(l['people']) > 0, (l.get('canEdit'), len(l['people'])))
pid = l['people'][0]['personId']
code, d, text = attempt(admin, 'DELETE', f'/training/impact-lines/{line}/required-people/{pid}')
check('DELETE without a reason is accepted (200)', code == 200, (code, text[:140]))
step('the picker: the header box ticks everybody that matches')
with sync_playwright() as pw:
    br = pw.chromium.launch(channel="msedge", headless=True)
    p = br.new_page(viewport={"width": 1500, "height": 1100})
    p.goto(B + "/login", wait_until="domcontentloaded"); p.wait_for_timeout(8000)
    p.locator("input").nth(0).press_sequentially("admin", delay=30)
    p.locator("input[type=password]").press_sequentially(PW, delay=20); p.keyboard.press("Enter"); p.wait_for_timeout(9000)
    p.evaluate("u => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }", "/training-management/document-impact-assessment")
    p.wait_for_timeout(7000)
    p.locator("input[type=text]:visible, input:not([type]):visible").nth(1).fill("SOP.10602"); p.wait_for_timeout(4000)
    p.locator("tbody tr").first.locator("button").last.click(); p.wait_for_timeout(1200)
    p.get_by_text(re.compile(r"(Send the List of People|danh sách người)", re.I)).last.click(force=True); p.wait_for_timeout(4000)
    p.get_by_role("button", name=re.compile(r"(Add People|Thêm Người)", re.I)).first.click(); p.wait_for_timeout(4000)
    p.screenshot(path=f"{OUT}/98-picker-before.png")
    p.get_by_label(re.compile(r"(Select all the people|Chọn tất cả những người khớp)")).first.click(force=True); p.wait_for_timeout(5000)
    p.screenshot(path=f"{OUT}/99-picker-select-all.png")
    print("footer:", [t for t in p.locator("text=/\d+ (selected|đã chọn)/").all_inner_texts()][:2])
    br.close()
