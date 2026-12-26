"""valkyrie, new look: the ruler of a master request that was prepared and not sent, made readable. Outline and size stay; only squares inside the figure change.
1. the reduction mixed ink lines, gold and ivory into brown dots: here every square inside takes ONE colour of a small palette by vote (thin ink lines count little, gold counts more), lone squares are cleaned away;
2. face, circlet, wings, belt, hem and axe are painted square by square (the reduction dropped both eyes).
usage: valkyrie-new_ruler.py <request dir> <upload/...-ruler.png>      run it again after every master_resend.py      squares: column, row of the ruler"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
F = Path(__file__).resolve().parent.parent; req, up = Path(sys.argv[1]), Path(sys.argv[2]); R = json.loads((req / 'request.json').read_text()); ax, ay = R['masterAt']; cell = R['cell'] if isinstance(R['cell'], int) else R['cell']['px']
keepsafe = req / 'master-before-paint.png'
if not keepsafe.exists(): keepsafe.write_bytes((req / 'master.png').read_bytes())
m = np.asarray(Image.open(keepsafe).convert('RGBA')).copy(); H, W = m.shape[:2]; assert (W, H) == (65, 82), (W, H); before = m.copy()
P = dict(K=(30, 19, 15), L=(253, 248, 234), E=(226, 219, 210), M=(168, 168, 186), D=(112, 114, 136), g=(248, 214, 128), G=(220, 164, 62), o=(168, 116, 54), t=(104, 182, 176), T=(52, 122, 124), c=(80, 124, 152), C=(40, 68, 90), d=(34, 48, 58),
         B=(122, 78, 50), b=(78, 48, 36), S=(253, 226, 196), s=(244, 192, 156), h=(252, 204, 150), H=(236, 142, 108), R=(200, 104, 86), r=(140, 62, 56), q=(96, 42, 42), w=(236, 242, 250), Z=(136, 148, 172), z=(94, 102, 122), O=(226, 116, 26), A=(164, 90, 24), a=(246, 184, 58), u=(112, 164, 190), j=(82, 126, 124), J=(38, 66, 74), n=(92, 44, 20), e=(214, 140, 112), **{'1': (28, 17, 12), '2': (214, 210, 215), '3': (254, 254, 254), '4': (110, 52, 14), '5': (237, 163, 46), '6': (238, 184, 144)})      # 1-6: the eyes, built like hacker's: lash line, white in its shade, white, iris dark, iris light, lid
names = list(P)[:-14]; pal = np.array([P[k] for k in names], float)
# 1. vote
d = Image.open(F / 'art/master/valkyrie-new/master_rgba.png').convert('RGBA'); d = d.crop(d.getchannel('A').point(lambda v: 255 if v > 127 else 0).getbbox()).resize((W * 12, H * 12), Image.LANCZOS); a = np.asarray(d).astype(float)
near = (((a[..., None, :3] - pal) * np.array([.9, 1.1, .9])) ** 2).sum(-1).argmin(-1); weight = np.array([dict(K=.3, b=.45, q=.5, d=.7, G=1.5, g=1.4, o=.9).get(k, 1) for k in names])
solid = m[..., 3] > 0; p = np.pad(solid, 1); inside = solid & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
votes = np.zeros((H, W, len(names)))
for i in range(len(names)): votes[..., i] = ((near == i) & (a[..., 3] > 127)).reshape(H, 12, W, 12).sum((1, 3)) * weight[i]
yy, xx = np.mgrid[:H, :W]; hair = (yy < 23) & (xx > 18 - (yy > 11) * 9) | (yy < 41) & (yy > 17) & (xx < 15 - (yy > 36) * 1) | (xx > 34) & (yy > 21) & (yy < 36) | (xx > 22) & (xx < 27) & (yy > 21) & (yy < 29)      # where hair and skin are; elsewhere armour, cloth, gold
for i, k in enumerate(names):
    if k in 'SshHRrq': votes[~hair, i] = 0
    elif k not in 'KtTCd' or k in 'tTCd' and k != 'K': votes[hair & ~((yy > 35) & (xx < 15) & (k in 'tTCdc')) & ~((yy > 22) & (xx > 22) & (k in 'tTCdLEMGgo')), i] = 0
pick = votes.argmax(-1)
for _ in range(2):
    old = pick.copy()
    for y, x in zip(*np.where(inside)):
        n = [old[j, i] for j in (y - 1, y, y + 1) for i in (x - 1, x, x + 1) if inside[j, i] and (j, i) != (y, x)]
        if n and n.count(old[y, x]) == 0: pick[y, x] = max(set(n), key=lambda v: (n.count(v), votes[y, x, v]))
m[inside, :3] = pal[pick[inside]].astype(np.uint8)
# the cape: another blue than the shaft; the blade: plain steel, its lower edge two squares of nearly white
IDX = {k: i for i, k in enumerate(names)}; out = lambda y, x: not solid[y, x] or not inside[y, x]
for y, x in zip(*np.where(inside)):
    k = names[pick[y, x]]
    if k in 'tT' and (y > 46 and x < 7 or 41 < y < 45 and x < 10): m[y, x, :3] = P['u']
    elif k in 'DzZM' and (46 < y < 53 and x < 14 or 52 < y < 56 and x < 10 or 41 < y < 47 and x < 13): m[y, x, :3] = P['c']
    elif k in 'ZzMDdCw' and x > 43 and y > 62: m[y, x, :3] = P['w'] if out(y + 1, x) or out(y + 2, x) else P['Z'] if y > 65 else P['z']
# the shaft: two squares, a dark teal and a darker one (as in look C; the cape is the pale one)
for x0, y0, x1, y1 in ((4.54, 45.2, 13.3, 47.8), (16.15, 49.35, 45.25, 58.3)):
    for x in range(int(x0), int(x1) + 1):
        y = round(y0 + (x + .5 - x0) * (y1 - y0) / (x1 - x0) - 1)
        for j, k in ((y - 1, 'd'), (y, 'j'), (y + 1, 'J'), (y + 2, 'd')):
            if inside[j, x] and k != 'd': m[j, x, :3] = P[k]
            elif inside[j, x] and names[pick[j, x]] in 'KdtTCc': n = 2 * j - y if j < y else j + 1; m[j, x, :3] = m[n, x, :3] if inside[n, x] else P['d']
# 2. painted: (row, first column, letters); '.' leaves the square
ROWS = json.loads((F / 'requests/valkyrie-new_ruler_rows.json').read_text()) if (F / 'requests/valkyrie-new_ruler_rows.json').exists() else []
for y, x, t in ROWS:
    for i, ch in enumerate(t):
        if ch != '.': assert m[y, x + i, 3] == 255, (y, x + i, 'outside the figure'); m[y, x + i, :3] = P[ch]
ref = np.asarray(Image.open(req / 'reference.png').convert('RGB')).copy()
for y, x in zip(*np.where(solid)): ref[(y + ay) * cell:(y + ay + 1) * cell, (x + ax) * cell:(x + ax + 1) * cell] = m[y, x, :3]
assert (m[..., 3] == before[..., 3]).all()
Image.fromarray(m, 'RGBA').save(req / 'master.png'); Image.fromarray(ref, 'RGB').save(req / 'reference.png'); up.write_bytes((req / 'reference.png').read_bytes())
R['master']['sha256'] = hashlib.sha256((req / 'master.png').read_bytes()).hexdigest(); R['rulerPainted'] = 'requests/valkyrie-new_ruler.py'; (req / 'request.json').write_text(json.dumps(R, ensure_ascii=False, indent=2) + '\n'); print('squares changed', int((m != before).any(-1).sum()), 'of', int(solid.sum()))
