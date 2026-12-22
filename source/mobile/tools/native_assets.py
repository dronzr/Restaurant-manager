# Replaces Capacitor's default icons and splash screens with Restaurant Manager's.
import sys, glob, os, json
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw
from icon import icon
root = sys.argv[1]
tmp = '/tmp/rm-icon-1024.png'; icon(1024, tmp)
big = Image.open(tmp).convert('RGBA')
def plate_only(size, scale):
    # the plate and cutlery without the green square, for adaptive icon foregrounds and splash screens
    S = 1024; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); src = big.copy()
    mask = Image.new('L', (S, S), 0); ImageDraw.Draw(mask).ellipse([S//2 - 340, S//2 - 340, S//2 + 340, S//2 + 340], fill=255)
    im.paste(src, (0, 0), mask)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0)); w = int(size * scale)
    out.paste(im.resize((w, w), Image.LANCZOS), ((size - w) // 2, (size - w) // 2), im.resize((w, w), Image.LANCZOS))
    return out
res = f'{root}/android/app/src/main/res'
for f in glob.glob(f'{res}/mipmap-*/ic_launcher.png') + glob.glob(f'{res}/mipmap-*/ic_launcher_round.png'):
    n = Image.open(f).size[0]
    im = big.resize((n, n), Image.LANCZOS)
    if 'round' in f:
        m = Image.new('L', (n, n), 0); ImageDraw.Draw(m).ellipse([0, 0, n - 1, n - 1], fill=255); im.putalpha(m)
    im.save(f)
for f in glob.glob(f'{res}/mipmap-*/ic_launcher_foreground.png'):
    n = Image.open(f).size[0]; plate_only(n, 0.62).save(f)
bg = f'{res}/values/ic_launcher_background.xml'
if os.path.exists(bg):
    open(bg, 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0E7A5A</color>\n</resources>\n')
for f in glob.glob(f'{res}/drawable*/splash.png'):
    w, h = Image.open(f).size
    s = Image.new('RGBA', (w, h), (14, 122, 90, 255)); p = plate_only(min(w, h), 0.42); s.paste(p, ((w - p.size[0]) // 2, (h - p.size[1]) // 2), p); s.convert('RGB').save(f)
# iPhone: one 1024 icon (Xcode makes the rest) and the splash images
ios = f'{root}/ios/App/App/Assets.xcassets'
for f in glob.glob(f'{ios}/AppIcon.appiconset/*.png'):
    n = Image.open(f).size[0]; big.resize((n, n), Image.LANCZOS).convert('RGB').save(f)
for f in glob.glob(f'{ios}/Splash.imageset/*.png'):
    w, h = Image.open(f).size
    s = Image.new('RGBA', (w, h), (14, 122, 90, 255)); p = plate_only(min(w, h), 0.32); s.paste(p, ((w - p.size[0]) // 2, (h - p.size[1]) // 2), p); s.convert('RGB').save(f)
print('done')
