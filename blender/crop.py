"""Crop raw renders to content, square-pad, resize -> assets/items/<id>.png (256) and <id>-s.png (64); contact sheet; manifest."""
import os, sys, json
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__))
raw = os.path.join(here, 'out_raw'); dst = os.path.join(here, '..', 'assets', 'items')
os.makedirs(dst, exist_ok=True)
def fit(im, size, margin):
    bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    im = im.crop(bb); w, h = im.size; s = max(w, h)
    pad = int(s * margin); S = s + 2 * pad
    sq = Image.new('RGBA', (S, S), (0, 0, 0, 0)); sq.paste(im, ((S - w) // 2, (S - h) // 2))
    return sq.resize((size, size), Image.LANCZOS)
def solid(im):  # make semi-transparent interior opaque white behind lines: composite on white where alpha>0 already opaque; keep as is
    return im
ids = sorted(f[:-4] for f in os.listdir(raw) if f.endswith('.png') and not f.endswith('-s.png'))
only = [a for a in sys.argv[1:]] or ids
for i in only:
    if i.startswith('proj-'):
        fit(Image.open(os.path.join(raw, i + '-s.png')).convert('RGBA'), 64, 0.03).save(os.path.join(dst, i + '.png'), optimize=True); continue
    fit(Image.open(os.path.join(raw, i + '.png')).convert('RGBA'), 256, 0.04).save(os.path.join(dst, i + '.png'), optimize=True)
    fit(Image.open(os.path.join(raw, i + '-s.png')).convert('RGBA'), 64, 0.03).save(os.path.join(dst, i + '-s.png'), optimize=True)
# sheet + manifest
sys.path.insert(0, os.path.join(here, 'items'))
names = {}
import re
src = open(os.path.join(here, '..', 'mods', 'items-list.js'), encoding='utf8').read()
for m in re.finditer(r"id: '([a-z-]+)', name: '([^']+)'", src): names[m.group(1)] = m.group(2)
order = list(names)
cols = 8; cw, ch = 150, 160
rows = (len(order) + cols - 1) // cols
sheet = Image.new('RGB', (cols * cw, rows * ch), 'white'); d = ImageDraw.Draw(sheet)
for k, i in enumerate(order):
    p = os.path.join(dst, i + '.png')
    if not os.path.exists(p): continue
    im = Image.open(p).resize((128, 128), Image.LANCZOS)
    x, y = (k % cols) * cw, (k // cols) * ch
    sheet.paste(im, (x + 11, y + 4), im); d.text((x + 8, y + 140), names[i], fill='black')
os.makedirs('/home/claude/blender/out', exist_ok=True)
sheet.save('/home/claude/blender/out/items_sheet.png')
man = {'base': 'items/', 'items': {i: {'icon': i + '.png', 'sprite': i + '-s.png'} for i in order if os.path.exists(os.path.join(dst, i + '.png'))}, 'projectiles': {}}
for f in sorted(os.listdir(dst)):
    if f.startswith('proj-'): man['projectiles'][f[5:-4]] = f
json.dump(man, open(os.path.join(dst, 'manifest.json'), 'w'), indent=1)
print(len(man['items']), 'items')
