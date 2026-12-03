"""DEV only (2026-12-03): the form of every sign-in screen sits in the middle between the logo row and the footer, as on the sign-in screen.
No sign-in needed (public screens). Measures the space above and below the content of the form."""
import os, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'screens'); B = 'http://localhost:3000'
JS = """() => {
  const left = document.querySelector('[data-auth-card] [class*="max-w-[400px]"]');
  if (!left) return null;
  const kids = [...left.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.auth-brand') && getComputedStyle(e).position !== 'fixed'; });
  const top = Math.min(...kids.map(e => e.getBoundingClientRect().top)), bottom = Math.max(...kids.map(e => e.getBoundingClientRect().bottom));
  const logo = document.querySelector('[data-login-logo], .auth-brand'), footer = left.parentElement.lastElementChild;
  const lb = logo.getBoundingClientRect().bottom, ft = footer.getBoundingClientRect().top;
  return { above: Math.round(top - lb), below: Math.round(ft - bottom) };
}"""
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    for w, h in [(1600, 1000), (1366, 768)]:
        ctx = br.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script("try{localStorage.setItem('eqms.ui.language.last','vi')}catch(e){}")
        p = ctx.new_page()
        for name, path in [('login', '/login'), ('forgot', '/forgot-password'), ('reset-invalid', '/reset-password?token=' + 'x' * 40)]:
            p.goto(B + path, wait_until='domcontentloaded'); p.wait_for_timeout(3500)
            m = p.evaluate(JS)
            print(f'{w}x{h} {name:14s}', m, 'difference', (m['above'] - m['below']) if m else None)
            if w == 1600: p.screenshot(path=os.path.join(OUT, f'770-centred-{name}.png'))
        ctx.close()
    br.close()
