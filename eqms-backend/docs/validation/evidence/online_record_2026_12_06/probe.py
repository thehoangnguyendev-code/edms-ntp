from chain_common import *
with Browser() as b:
    p = b.login('dco.test1')
    b.open(p, f"/documents/online-records/{S['recordId']}/edit", 4000)
    p.locator('iframe[name="frameEditor"]').wait_for(timeout=90000); p.wait_for_timeout(14000)
    f = [x for x in p.frames if x.name == 'frameEditor'][0]
    print(f.evaluate("""() => { const e = window.Asc && window.Asc.editor; if (!e) return 'no editor';
       const names = []; let o = e; while (o && o !== Object.prototype) { names.push(...Object.getOwnPropertyNames(o)); o = Object.getPrototypeOf(o); }
       return names.filter(n => /InputText|pluginMethod_(Get|Input|Paste)|asc_enterText|asc_AddText/i.test(n)).slice(0, 40) }"""))
