"""valkyrie: the approved design (art/inbox/valkyrie-take1-fix.png, untouched) -> art/inbox/valkyrie-take1-eyes.png, the reference of the pixel master only.
At 83 rows fringe, eyebrows and eyes ran together into one dark bar and the model copied it (master take 1: the far eye was one blue square). Here the fringe is one row high, the eyebrows are thin, both eyes are larger, each iris stands in the middle of one column of the 83-row grid (one cell = 22.5 px from (266, 90)) and is plain blue, so the ruler shows them.
usage: valkyrie-ruler_face.py [out png]      coordinates: px of the 2048 px picture"""
import sys
from pathlib import Path
import numpy as np
import scipy.ndimage as nd
from PIL import Image, ImageDraw
F = Path(__file__).resolve().parent.parent; out = Path(sys.argv[1]) if len(sys.argv) > 1 else F / 'art/inbox/valkyrie-take1-eyes.png'
im = Image.open(F / 'art/inbox/valkyrie-take1-fix.png').convert('RGBA'); a = np.asarray(im).astype(float); N = im.width; src = a.copy(); SKIN = np.array([246, 190, 152])
def poly(p): m = Image.new('L', im.size, 0); ImageDraw.Draw(m).polygon(p, fill=255); return np.asarray(m) > 0
# the forehead between the first row of the fringe and the eyelids: skin where there was dark hair or an eyebrow
rim = [(772, 352), (800, 344), (840, 338), (890, 338), (915, 350), (945, 368), (970, 350), (990, 340), (1000, 352)]
m = poly(rim + [(1000, 392), (985, 392), (955, 396), (930, 402), (905, 392), (870, 384), (830, 384), (800, 392), (772, 410)])
w = nd.gaussian_filter(m.astype(float), 2.5)[..., None]; a[..., :3] = a[..., :3] * (1 - w) + SKIN * w
# the eyes, larger about their centres
def eye(c, r, k, to):
    global a
    yy, xx = np.mgrid[:N, :N]; q = np.stack([nd.map_coordinates(src[..., i], [(yy - to[1]) / k + c[1], (xx - to[0]) / k + c[0]], order=1) for i in range(4)], -1)
    d = ((xx - to[0]) / (r[0] * k)) ** 2 + ((yy - to[1]) / (r[1] * k)) ** 2; w = np.clip((1.15 - d) / .3, 0, 1)[..., None]; a = a * (1 - w) + q * w
eye((848, 410), (44, 25), 1.4, (835, 410)); eye((960, 412), (27, 24), 1.4, (950, 412))
o = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA'); d = ImageDraw.Draw(o)
for x, w in ((839, 13), (952, 12)): d.ellipse((x - w, 384, x + w, 429), fill=(66, 116, 170, 255), outline=(38, 62, 96, 255), width=2); d.ellipse((x - 4, 398, x + 4, 410), fill=(28, 44, 70, 255)); d.ellipse((x - 9, 391, x - 3, 397), fill=(250, 250, 250, 255))
d.line([(806, 366), (845, 360), (892, 374)], fill=(92, 62, 60, 255), width=7, joint='curve'); d.line([(940, 378), (968, 366), (990, 364)], fill=(92, 62, 60, 255), width=7, joint='curve'); o.save(out); print(out)
