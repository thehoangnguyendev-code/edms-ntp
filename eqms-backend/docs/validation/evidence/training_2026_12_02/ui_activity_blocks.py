"""DEV only (2026-12-02): the activity page in full (the block of the departments that need training, the sessions and their people). One login (admin). DEVPW from the environment."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); S = json.load(open(os.path.join(HERE, 'state.json')))
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    p = br.new_context(viewport={'width': 1600, 'height': 1000}).new_page(); p.set_default_timeout(25000)
    p.goto('http://localhost:3000/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(os.environ['DEVPW']); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    b = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if b.count(): b.first.click(); p.wait_for_timeout(1500)
    p.goto(f"http://localhost:3000/training-management/activities/{S['activityId']}", wait_until='domcontentloaded'); p.wait_for_timeout(8000)
    p.evaluate("document.querySelectorAll('*').forEach(e => { const s = getComputedStyle(e); if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight) e.scrollTop = 700 })")
    p.wait_for_timeout(1500)
    p.screenshot(path=os.path.join(HERE, 'screens', '621-activity-scrolled-sessions-and-departments.png')); print('ok')
    br.close()
