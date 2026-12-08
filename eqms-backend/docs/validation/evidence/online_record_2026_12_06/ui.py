"""DEV only (2026-12-06): browser helpers of the online record run. One login per person and script run. DEVPW from the environment, never written."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); SHOTS = os.path.join(HERE, 'screens'); os.makedirs(SHOTS, exist_ok=True)
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
PW = os.environ['DEVPW']; B = 'http://localhost:3000'
STATE = json.load(open(os.path.join(HERE, 'state.json'), encoding='utf-8'))
results = []


def check(name, ok, detail=''):
    results.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  [{detail}]'), flush=True)


def shot(page, name):
    page.screenshot(path=os.path.join(SHOTS, name + '.png')); print('shot', name, flush=True)


def save_state(**more):
    STATE.update(more); json.dump(STATE, open(os.path.join(HERE, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False)


class Browser:
    def __enter__(self):
        self.pw = sync_playwright().start(); self.br = self.pw.chromium.launch(channel='msedge', headless=True); self.errors = []
        return self

    def login(self, user):
        ctx = self.br.new_context(viewport={'width': 1600, 'height': 1000}); p = ctx.new_page(); p.set_default_timeout(30000)
        p.on('pageerror', lambda e: self.errors.append(f'{user}: {e}'))
        p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(2500)
        p.locator('input[name=username]').fill(user); p.locator('input[name=password]').fill(PW); p.keyboard.press('Enter'); p.wait_for_timeout(8000)
        return p

    def open(self, p, path, wait=6000):
        p.goto(B + path, wait_until='domcontentloaded'); p.wait_for_timeout(wait)
        vi = p.get_by_text('Tiếng Việt').locator('visible=true')
        if vi.count() and vi.last.is_enabled():
            vi.last.click(); p.wait_for_timeout(2500)

    def __exit__(self, *a):
        self.br.close(); self.pw.stop()


def button(p, label):
    return p.get_by_role('button', name=re.compile('^' + re.escape(label) + '$', re.I)).locator('visible=true').first


def sign(p, username, reason):
    """The electronic signature dialog: user name, reason, password."""
    d = p.get_by_role('dialog').locator('visible=true').last
    inputs = d.locator('input:visible')
    d.locator('input[type=password]').fill(PW)
    for i in range(inputs.count()):
        el = inputs.nth(i)
        if el.get_attribute('type') in ('password', 'checkbox', 'radio'): continue
        if not el.input_value() and not el.is_disabled(): el.fill(username if i == 0 else reason)
    areas = d.locator('textarea:visible')
    if areas.count(): areas.first.fill(reason)
    p.wait_for_timeout(500)
    d.locator('button:visible').filter(has_text=re.compile(r'(Ký|Sign|Xác nhận|Confirm)', re.I)).last.click()


def summary(browser):
    check('no page error', not browser.errors, browser.errors[:3])
    print(f'\n{sum(results)} of {len(results)} checks passed')
