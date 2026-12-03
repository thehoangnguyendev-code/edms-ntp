"""Measures nested rounded surfaces on DEV screens: where a rounded surface sits close to a corner of a rounded parent surface, the inner radius should be
outer radius minus the gap (concentric corners). Read only: nothing is clicked that saves. One login (admin). DEVPW from the environment, never written.
Output: radius_report_all.json (every mismatch with page, selectors and numbers) and radius_report_all.md (grouped)."""
import json, os, re, sys
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
PW = os.environ['DEVPW']; B = os.environ.get('BASE', 'http://localhost:3000')
STATE = json.load(open(r'd:\edms-project\eqms-backend\docs\validation\evidence\training_2026_12_02\state.json'))

MEASURE = r"""
(page) => {
  const px = (v) => parseFloat(v) || 0;
  const visible = (e, r) => r.width > 6 && r.height > 6 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && +getComputedStyle(e).opacity > 0.05;
  const surface = (e, cs) => {
    if (e.tagName === 'IMG' || e.tagName === 'VIDEO' || e.tagName === 'CANVAS') return true;
    const bg = cs.backgroundColor; const hasBg = bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg);
    const hasBorder = ['Top','Right','Bottom','Left'].some((s) => px(cs['border'+s+'Width']) > 0 && !/rgba\(0, 0, 0, 0\)/.test(cs['border'+s+'Color']));
    const hasImage = cs.backgroundImage && cs.backgroundImage !== 'none';
    return hasBg || hasBorder || hasImage || (cs.boxShadow && cs.boxShadow !== 'none');
  };
  const corners = ['TopLeft','TopRight','BottomRight','BottomLeft'];
  const radius = (cs, k, r) => Math.min(px(cs['border'+k+'Radius']), r.width / 2, r.height / 2);
  const desc = (e) => {
    const cls = (typeof e.className === 'string' ? e.className : (e.getAttribute('class') || '')).split(/\s+/).filter(Boolean);
    const keep = cls.filter((c) => /rounded|^p[xytrbl]?-|^bg-|border|^w-|^h-|^size-|shadow/.test(c)).slice(0, 10);
    const attrs = ['role','data-auth-card','data-login-carousel','aria-label','type'].filter((a) => e.hasAttribute(a)).map((a) => a + '=' + (e.getAttribute(a) || '').slice(0, 30));
    return { tag: e.tagName.toLowerCase(), cls: keep.join(' '), allCls: cls.slice(0, 18).join(' '), attrs: attrs.join(' '), text: (e.innerText || e.getAttribute('alt') || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
  };
  const out = [];
  const all = Array.from(document.querySelectorAll('body *'));
  for (const e of all) {
    const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    if (!visible(e, r) || !surface(e, cs)) continue;
    if (!corners.some((k) => px(cs['border'+k+'Radius']) > 0) && e.tagName !== 'IMG') continue;
    // nearest rounded surface around it
    let a = e.parentElement;
    while (a && a !== document.body) {
      const acs = getComputedStyle(a);
      if (surface(a, acs) && corners.some((k) => px(acs['border'+k+'Radius']) > 0)) break;
      a = a.parentElement;
    }
    if (!a || a === document.body) continue;
    const acs = getComputedStyle(a); const ar = a.getBoundingClientRect();
    if (!visible(a, ar)) continue;
    for (const k of corners) {
      const R = radius(acs, k, ar); if (R < 6) continue;
      const bx = k.includes('Left') ? px(acs.borderLeftWidth) : px(acs.borderRightWidth);
      const by = k.includes('Top') ? px(acs.borderTopWidth) : px(acs.borderBottomWidth);
      const dx = (k.includes('Left') ? r.left - ar.left : ar.right - r.right) - bx;
      const dy = (k.includes('Top') ? r.top - ar.top : ar.bottom - r.bottom) - by;
      if (dx < 0.5 || dy < 0.5) continue;           // touching or clipped by the parent: not a concentric case
      const gap = Math.max(dx, dy);
      const Rin = R - (bx + by) / 2;                 // the inner edge of the parent border
      const near = gap < Rin;
      const expected = near ? Math.max(0, Rin - gap) : null;
      const actual = radius(cs, k, r);
      if (near && Math.abs(actual - expected) <= 2) continue;
      if (!near && actual < R - 0.5) continue;        // far from the corner and less round than the parent: fine
      out.push({ near, page, corner: k, outer: Math.round(R * 10) / 10, gap: Math.round(gap * 10) / 10, gapXY: [Math.round(dx), Math.round(dy)],
                 inner: Math.round(actual * 10) / 10, expected: Math.round(expected * 10) / 10, parent: desc(a), child: desc(e) });
      break;                                          // one corner per pair is enough
    }
  }
  return out;
}
"""

PAGES = [
    ('dashboard', '/dashboard', None),
    ('documents', '/documents/all', None),
    ('document-detail', f"/documents/{STATE['documentId']}", None),
    ('revision-detail', f"/documents/revisions/{STATE['revisionId']}", None),
    ('training-activities', '/training-management/activities', None),
    ('activity-detail', f"/training-management/activities/{STATE['activityId']}", None),
    ('activity-participants', f"/training-management/activities/{STATE['activityId']}", 'Participants|Người tham gia'),
    ('impact-assessment', '/training-management/document-impact-assessment', None),
    ('matrix', '/training-management/matrix', None),
    ('tests-library', '/training-management/tests-library', None),
    ('my-training', '/training-management/my-training', None),
    ('compliance', '/training-management/compliance', None),
    ('notifications', '/notifications', None),
    ('audit-trail', '/audit-trail', None),
    ('report-library', '/report/templates', None),
    ('report-history', '/report/history', None),
    ('users', '/settings/users', None),
    ('config-general', '/settings/configuration/general', None),
    ('config-signin', '/settings/configuration/general', 'Sign-In Screen'),
    ('notification-settings', '/settings/notifications', None),
    ('backups', '/backup-restore/backups', None),
]

found, seen_pages = [], []
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    ctx = br.new_context(viewport={'width': 1600, 'height': 1000})
    p = ctx.new_page(); p.set_default_timeout(25000)
    p.goto(B + '/login', wait_until='domcontentloaded'); p.wait_for_timeout(4000)
    found += p.evaluate(MEASURE, 'login'); seen_pages.append('login')
    p.locator('input[name=username]').fill('admin'); p.locator('input[name=password]').fill(PW)
    p.keyboard.press('Enter'); p.wait_for_timeout(8000)
    btn = p.get_by_role('button', name=re.compile(r'Continue Working|Tiếp tục làm việc', re.I))
    if btn.count(): btn.first.click(); p.wait_for_timeout(1500)
    for name, path, tab in PAGES:
        try:
            p.goto(B + path, wait_until='domcontentloaded'); p.wait_for_timeout(6000)
            if tab:
                t = p.get_by_role('tab', name=re.compile(tab, re.I))
                (t.first if t.count() else p.get_by_text(re.compile(rf'^\s*({tab})\s*$', re.I)).first).click(); p.wait_for_timeout(2500)
            found += p.evaluate(MEASURE, name); seen_pages.append(name)
            # a select or menu opened, then closed with Escape (nothing chosen)
            if name in ('documents', 'training-activities'):
                opener = p.locator('button[aria-haspopup], [role=combobox]').first
                if opener.count():
                    opener.click(); p.wait_for_timeout(900)
                    found += p.evaluate(MEASURE, name + ' (dropdown open)'); seen_pages.append(name + ' (dropdown open)')
                    p.keyboard.press('Escape'); p.wait_for_timeout(400)
            print('measured', name, flush=True)
        except Exception as ex:
            print('skipped', name, str(ex)[:120], flush=True)
    br.close()

# group the same pair of components wherever it shows
groups = {}
for f in found:
    key = (f['parent']['cls'], f['child']['cls'], f['child']['tag'], f['outer'], f['gap'], f['inner'])
    g = groups.setdefault(key, {**f, 'pages': [], 'count': 0})
    g['count'] += 1
    if f['page'] not in g['pages']: g['pages'].append(f['page'])
ranked = sorted(groups.values(), key=lambda g: (-len(g['pages']), -g['count']))
json.dump({'pages': seen_pages, 'mismatches': found, 'groups': ranked}, open(os.path.join(HERE, 'radius_report_all.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
lines = [f"# Nested radius audit (DEV, 1600x1000)", '', f"Pages: {len(seen_pages)} · mismatches: {len(found)} · distinct pairs: {len(ranked)}", '',
         '| # | Pages | Times | Outer | Gap | Inner now | Inner expected | Parent | Child |', '|---|---|---|---|---|---|---|---|---|']
for i, g in enumerate(ranked, 1):
    par = f"{g['parent']['tag']} `{g['parent']['cls']}` {g['parent']['attrs']}".replace('|', '/')
    chi = f"{g['child']['tag']} `{g['child']['cls']}` {g['child']['text'][:25]}".replace('|', '/')
    lines.append(f"| {i} | {len(g['pages'])}: {', '.join(g['pages'][:4])}{'…' if len(g['pages']) > 4 else ''} | {g['count']} | {g['outer']} | {g['gap']} | {g['inner']} | {g['expected']} | {par} | {chi} |")
open(os.path.join(HERE, 'radius_report_all.md'), 'w', encoding='utf-8').write('\n'.join(lines))
print('pages', len(seen_pages), 'mismatches', len(found), 'pairs', len(ranked))
