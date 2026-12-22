# Draws the Restaurant Manager app icon: a white plate with a QR corner and cutlery on green.
import sys
from PIL import Image, ImageDraw
def icon(size, out, pad_ratio=0.0):
    S = size * 4
    im = Image.new('RGBA', (S, S), (14, 122, 90, 255))
    d = ImageDraw.Draw(im)
    p = int(S * pad_ratio)
    c = S // 2; r = int((S - 2 * p) * 0.33)
    d.ellipse([c - r, c - r, c + r, c + r], fill=(255, 255, 255, 255))
    r2 = int(r * 0.78)
    d.ellipse([c - r2, c - r2, c + r2, c + r2], outline=(231, 244, 239, 255), width=max(2, S // 120))
    g = (14, 122, 90, 255); w = max(3, S // 48)
    # fork
    fx = c - int(r * 0.28); top = c - int(r * 0.48); bot = c + int(r * 0.5)
    for dx in (-int(r * 0.09), 0, int(r * 0.09)):
        d.line([fx + dx, top, fx + dx, c - int(r * 0.12)], fill=g, width=w)
    d.arc([fx - int(r * 0.12), c - int(r * 0.3), fx + int(r * 0.12), c - int(r * 0.02)], 0, 180, fill=g, width=w)
    d.line([fx, c - int(r * 0.05), fx, bot], fill=g, width=int(w * 1.2))
    # knife
    kx = c + int(r * 0.26)
    d.polygon([(kx, top), (kx + int(r * 0.13), top + int(r * 0.12)), (kx + int(r * 0.13), c + int(r * 0.05)), (kx, c + int(r * 0.05))], fill=g)
    d.line([kx + int(r * 0.05), c, kx + int(r * 0.05), bot], fill=g, width=int(w * 1.2))
    # QR corner marks
    q = int(S * 0.11) if not pad_ratio else int(S * 0.08); o = p + int(S * 0.09); t = max(3, S // 60)
    for (x, y) in [(o, o), (S - o - q, o), (o, S - o - q)]:
        d.rounded_rectangle([x, y, x + q, y + q], radius=q // 5, outline=(255, 255, 255, 235), width=t)
        d.rounded_rectangle([x + q // 3, y + q // 3, x + q - q // 3, y + q - q // 3], radius=q // 10, fill=(245, 165, 36, 255))
    im = im.resize((size, size), Image.LANCZOS)
    im.save(out)
for sz in sys.argv[2:]:
    icon(int(sz), f"{sys.argv[1]}/icon-{sz}.png")
