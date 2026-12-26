"""Any character: old art (cut down to the master's rows; left out when there is none) | every reading of the pixel master | finished characters, whole figures 8x; below them the heads 20x.
usage: master_vs_old.py <slug> <reading png,reading png,...> [finished characters, comma separated; for an enemy name enemies] [head box of the master: left,top,right,bottom in cells]   -> review/<slug>/master-vs-old.png
example: master_vs_old.py huntress art/pixel/huntress-redraw-t1/huntress.png,art/pixel/huntress-redraw-t1-c64/huntress.png archer,scholar"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
F = Path(__file__).resolve().parent.parent; slug, reads = sys.argv[1], sys.argv[2].split(","); others = (sys.argv[3] if len(sys.argv) > 3 else "archer,scholar").split(",")
box = [int(v) for v in sys.argv[4].split(",")] if len(sys.argv) > 4 else None
sys.path.append(str(F / "tools")); from old_art import NOT_HERE, OLD_ART
OLD = next((p for p in (OLD_ART / q for q in (f"player/{slug}/character/frame_01.png", f"enemy/{slug}/idle/frame_01.png")) if p.exists()), None)
if not OLD: print(f"no old picture of {slug}: only the finished characters stand beside it" if OLD_ART.is_dir() else NOT_HERE)
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists()); BG = (112, 118, 130)
def solid(p):
    a = np.array(Image.open(p).convert("RGBA")); a[..., 3] = np.where(a[..., 3] > 127, 255, 0); a[a[..., 3] == 0] = 0; i = Image.fromarray(a); return i.crop(i.getbbox())
ms = [solid(p) for p in reads]; n = ms[0].height; old = solid(OLD) if OLD else None; f1 = ImageFont.truetype(FONT, 26)
def head(i, b=None): return i.crop(b) if b else i.crop((0, 0, i.width, round(i.height * .40)))
def up(i, k): return i.resize((i.width * k, i.height * k), 0)
def fit(i, h): return i.resize((round(i.width * h / i.height), h), 0)
names = [f"{slug} 母圖 {Path(p).parent.name}" for p in reads]
top = ([("來源圖", fit(old, n * 8))] if old else []) + [(t, up(i, 8)) for t, i in zip(names, ms)] + [(s, up(solid(F / f"sprites/{s}/{s}.png"), 8)) for s in others]
heads = [head(i, box) for i in ms]; hh = heads[0].height * 14
low = ([("來源圖的頭", fit(head(old), hh))] if old else []) + [(t, up(i, 14)) for t, i in zip(names, heads)]
game = [(t, up(i, 2)) for t, i in [(slug, i) for i in ms] + [(s, solid(F / f"sprites/{s}/{s}.png")) for s in others]]
def col(t, i): return max(i.width + 20, int(f1.getlength(t)) + 1)     # a column is as wide as its picture or its title, whichever is wider
R = [(r, max(i.height for _, i in r)) for r in (top, low, game)]; W = max(sum(col(t, i) + 30 for t, i in r) + 20 for r, _ in R)
o = Image.new("RGB", (W, sum(h + 80 for _, h in R)), (24, 24, 30)); d = ImageDraw.Draw(o); y = 10
for r, h in R:
    x = 20
    for t, i in r: d.text((x, y), t, font=f1, fill="white"); w = col(t, i); d.rectangle((x, y + 40, x + w, y + 50 + h), fill=BG); o.paste(i, (x + (w - i.width) // 2, y + 45 + h - i.height), i); x += w + 30
    y += h + 80
p = F / f"review/{slug}/master-vs-old.png"; p.parent.mkdir(parents=True, exist_ok=True); o.save(p); print(p, o.size, "sizes", [i.size for i in ms])
