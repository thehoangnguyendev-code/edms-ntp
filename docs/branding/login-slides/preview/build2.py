"""Sign-in slides with the device frames of devices.css v0.2.0 (MIT, github.com/picturepan2/devices.css): MacBook Pro (M1), iPad Pro, iPhone 14 Pro.
Real DEV screens go in the screens. 1360 x 1600 JPEG (0.85): the picture panel is between 0.70 (Card frame, wide window) and 1.06 (Full frame) wide for
its height, so the picture is cut by less than 10% on any side; the devices stay inside x 80-600, y 175-505 of the 680 x 800 stage, clear of the label above
and of the text below in every frame. The slides go to docs/branding/login-slides (to upload), the reviews to preview/preview-N.jpg and tat-ca-slide.jpg.
Shots, screens and pages are in the work folder (SLIDES_WORK, as capture2.py); devices.css from DEVICES_CSS or <work>/devcss/package/dist/devices.min.css."""
import io, json, os, pathlib, shutil, sys, tempfile
from PIL import Image
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HERE = pathlib.Path(__file__).parent
WORK = pathlib.Path(os.environ.get('SLIDES_WORK') or pathlib.Path(tempfile.gettempdir()) / 'eqms-login-slides')
SH = WORK / 'shots2'
TMP = WORK / 'screens'; TMP.mkdir(parents=True, exist_ok=True)
OUT = WORK / 'out2'; OUT.mkdir(exist_ok=True)
DEVCSS = pathlib.Path(os.environ.get('DEVICES_CSS') or WORK / 'devcss' / 'package' / 'dist' / 'devices.min.css').read_text(encoding='utf-8')
W, H = 680, 800
SLIDES = json.load(open(HERE / 'slides2.json', encoding='utf-8'))

# native sizes of devices.css (px) and their screens
NATIVE = {'mac': (740, 434), 'ipad': (560, 778), 'iphone': (428, 868)}
CLS = {'mac': 'device-macbook-pro device-spacegray', 'ipad': 'device-ipad-pro device-spacegray', 'iphone': 'device-iphone-14-pro device-black'}


def phone_screen(name):
    """The iPhone 14 Pro screen is 390 x 830 with the Dynamic Island on top: a white status area of 47 px, then the screen of the app."""
    src = Image.open(SH / f'{name}.png').convert('RGB')          # 780 x 1688 (2x)
    k = src.width / 390
    out = Image.new('RGB', (src.width, round(830 * k)), 'white')
    top = round(47 * k)
    out.paste(src.crop((0, 0, src.width, out.height - top)), (0, top))
    from PIL import ImageDraw, ImageFont
    dr = ImageDraw.Draw(out); u = lambda v: round(v * k)
    font = ImageFont.truetype('C:/Windows/Fonts/seguisb.ttf', u(15.5))
    dr.text((u(66), u(28)), '9:41', font=font, fill='#000', anchor='mm')
    for i, h in enumerate((4, 6, 8.5, 11)):                     # signal
        x = u(296 + i * 5.2); dr.rounded_rectangle((x, u(33 - h), x + u(3.4), u(33)), radius=u(1), fill='#000')
    dr.rounded_rectangle((u(322), u(22.5), u(346), u(34)), radius=u(3.5), outline='#000', width=max(1, u(1)))   # battery
    dr.rounded_rectangle((u(324), u(24.5), u(341), u(32)), radius=u(2), fill='#000')
    dr.rounded_rectangle((u(347.5), u(26), u(349.5), u(30.5)), radius=u(1), fill='#000')
    f = TMP / f'{name}-iphone.png'; out.save(f); return f


CSS = """
*{margin:0;padding:0}
body{background:#000;font-family:Inter,'Segoe UI',system-ui,sans-serif}
#stage{position:relative;width:680px;height:800px;overflow:hidden;background:var(--bg)}
.glow{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);background-size:40px 40px;
  -webkit-mask-image:radial-gradient(ellipse 80% 60% at 50% 35%,#000 30%,transparent 75%)}
.fade{position:absolute;inset:auto 0 0 0;height:300px;background:linear-gradient(to bottom,transparent,rgba(2,12,10,.72) 55%,rgba(2,10,8,.92))}
.chip{position:absolute;left:56px;top:86px;display:flex;align-items:center;gap:8px;padding:6px 12px 6px 9px;border-radius:999px;
  background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.18);color:#fff;font-size:11.5px;font-weight:600;letter-spacing:.02em}
.chip i{width:8px;height:8px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px rgba(255,255,255,.12)}
.place{position:absolute;transform-origin:0 0}
.place .device{filter:drop-shadow(0 30px 40px rgba(0,0,0,.55)) drop-shadow(0 8px 14px rgba(0,0,0,.35))}
.place img.device-screen{object-fit:cover;object-position:top left}
.veil{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.8),rgba(0,0,0,.25) 50%,rgba(0,0,0,.1))}
.txt{position:absolute;left:30px;right:30px;bottom:74px;color:#fff}
.txt h2{font-size:25px;line-height:1.2;font-weight:600;letter-spacing:-.01em;max-width:500px}
.txt p{margin-top:10px;font-size:13px;line-height:1.55;color:rgba(255,255,255,.8);max-width:480px}
.bars{position:absolute;left:30px;bottom:40px;display:flex;gap:7px}.bars span{width:44px;height:3px;border-radius:3px;background:rgba(255,255,255,.3)}.bars span.on{background:#fff}
"""


def device(d):
    src = phone_screen(d['shot']) if d['kind'] == 'iphone' else SH / f"{d['shot']}.png"
    w, _ = NATIVE[d['kind']]
    k = d['w'] / w
    parts = ''.join(f"<div class='device-{p}'></div>" for p in ('stripe', 'header', 'sensors', 'btns', 'power', 'home'))
    return (f"<div class='place' style='left:{d['x']}px;top:{d['y']}px;transform:scale({k:.4f});z-index:{d.get('z', 1)}'>"
            f"<div class='device {CLS[d['kind']]}'><div class='device-frame'><img class='device-screen' src='{src.as_uri()}'></div>{parts}</div></div>")


def page(s, idx, total, review):
    a = s['accent']
    bg = f"radial-gradient(120% 80% at 20% 0%,{s['bg1']} 0%,{s['bg2']} 55%,#03110d 100%)"
    glows = (f"<div class='glow' style='left:-80px;top:-60px;width:360px;height:360px;background:{a};opacity:.35'></div>"
             f"<div class='glow' style='right:-120px;top:180px;width:380px;height:320px;background:{s['bg1']};opacity:.5'></div>")
    extra = ''
    if review:
        bars = ''.join(f"<span class='{'on' if i == idx else ''}'></span>" for i in range(total))
        extra = f"<div class='veil'></div><div class='txt'><h2>{s['title']}</h2><p>{s['subtitle']}</p></div><div class='bars'>{bars}</div>"
    return (f"<html><head><meta charset='utf-8'><style>{DEVCSS}</style><style>{CSS}</style></head><body><div id='stage' style='--bg:{bg};--accent:{a}'>"
            f"{glows}<div class='grid'></div>{''.join(device(d) for d in s['devices'])}<div class='fade'></div>{extra}</div></body></html>")


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='msedge', headless=True)
    pg = br.new_page(viewport={'width': W, 'height': H}, device_scale_factor=2)
    for i, s in enumerate(SLIDES):
        for review in (False, True):
            f = WORK / f"_t{i}.html"; f.write_text(page(s, i, len(SLIDES), review), encoding='utf-8')
            pg.goto(f.as_uri()); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(300)
            im = Image.open(io.BytesIO(pg.locator('#stage').screenshot())).convert('RGB')
            name = OUT / (f"preview-{i + 1}.jpg" if review else f"slide-{i + 1}-{s['file']}.jpg")
            im.save(name, 'JPEG', quality=90, optimize=True, progressive=True, subsampling=0)
            print(name.name, im.size, round(name.stat().st_size / 1024), 'KB')
    br.close()
    sheet = Image.new('RGB', (3 * W, 2 * H))
    for k in range(len(SLIDES)):
        sheet.paste(Image.open(OUT / f'preview-{k + 1}.jpg').resize((W, H)), ((k % 3) * W, (k // 3) * H))
    sheet.save(OUT / 'tat-ca-slide.jpg', quality=88)
    if '--publish' in sys.argv:   # after review: the slides and their previews into the repository
        for i, s in enumerate(SLIDES):
            shutil.copyfile(OUT / f"slide-{i + 1}-{s['file']}.jpg", HERE.parent / f"slide-{i + 1}-{s['file']}.jpg")
            shutil.copyfile(OUT / f"preview-{i + 1}.jpg", HERE / f"preview-{i + 1}.jpg")
        shutil.copyfile(OUT / 'tat-ca-slide.jpg', HERE / 'tat-ca-slide.jpg')
        print('published to', HERE.parent)
