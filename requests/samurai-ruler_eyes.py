"""samurai: the ruler of a master request that was prepared and not sent, repaired by hand (the reduction to 83 rows had dropped both eyes and the mouth, the cream-white of the handle and of the belt, the gold of the guard, of the cap and of the stripes, and the wine red of the sheath).
Only squares of the figure are painted, the outline of the figure stays. Colours and places are those of the design picture: column = (x - 475) / 21.84, row = (y - 130) / 22.3.
usage: samurai-ruler_eyes.py <request dir> <upload/...-ruler.png>      columns and rows: squares of the 50x83 ruler"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
req, up = Path(sys.argv[1]), Path(sys.argv[2]); R = json.loads((req / 'request.json').read_text()); ax, ay = R['masterAt']; cell = R['cell'] if isinstance(R['cell'], int) else R['cell']['px']
m = np.asarray(Image.open(req / 'master.png').convert('RGBA')).copy(); ref = np.asarray(Image.open(req / 'reference.png').convert('RGB')).copy(); before = m.copy(); assert m.shape[:2] == (83, 50), m.shape
C = {'O': '1e130f', 'S': 'f5c99d', 's': 'dfa67a', 'n': 'b8734b', 'M': '7b4630', 'D': '26222a', 'W': 'f1ead8', 'P': '4a2a1a', 'A': 'a5673a', 'h': '2c2f3b', 'H': '434956', 'L': '71809a', 'V': 'aaa7a5', 'v': '85848a',
     'G': 'e9bb52', 'g': 'b08232', 'c': 'bcb095', 'C': 'e6dcc2', 'd': '5b4332', 'R': 'a03a44', 'r': '74232e', 'k': '4a151c', 'b': '8c6439'}
ROWS = {  # row: (first column, squares); '.' leaves a square alone
    2: (14, 'hLLHh'), 3: (13, 'HLLHHHh...hHLLLh'), 4: (13, 'hHHHHhcC.hHLLHHHh'), 5: (12, 'hhHHhhcC.hHHLLHHhhh'), 6: (12, 'hhhHhhC.hhHHHHHhhHh'), 7: (13, 'hhhhc..hHhhhhhhhhh'),
    8: (17, 'c..VVhh'), 9: (20, 'vVVDsSSSSSS'), 10: (21, 'vVsDDDSSDDSS'), 11: (22, 'ssSSSSSSSSS'), 12: (19, 'ss.ssDDDSSDDS'), 13: (19, 'sn.ssWPASSWPS'), 14: (19, 'sn.ssWAASSWAS'), 15: (20, 's.ssSSSSSSsS'), 16: (22, 'ssSSSSsnnS'), 17: (22, 'ssSSSSSSSS'), 18: (22, 'dsSSMMMMSS'),
    19: (24, 'shhSSSh'), 20: (21, 'sssnhhHHhh'), 21: (21, 'CssnnhhHhh'), 22: (21, 'hCSSsnhhn'), 23: (23, 'CSSsc'), 24: (24, 'CSsc'), 25: (24, 'CCcc'), 26: (25, 'Cc'),
    41: (24, 'CCWWWWCC'), 42: (24, 'CWcCcWCc'), 43: (24, 'cCcccCcc'),
    35: (38, 'G'), 36: (35, '.sSGG'), 37: (35, 'sSSGG'), 38: (35, 'rrrgG'), 39: (35, 'SSSgG'), 40: (34, 'rsSsg'),
    78: (17, 'WWbb.........bbbbCWWWb'), 79: (15, 'WWWbbW...........bbbbbb'), 80: (15, 'WWWbCb'), 81: (15, 'bbbbbb'), 76: (28, 'CCCCCWWWb'), 77: (28, 'bCCCbbCWWb'), 75: (28, 'CCCCC')}
px = lambda c: tuple(int(C[c][i:i + 2], 16) for i in (0, 2, 4)); inside = lambda x, y: 0 <= x < 50 and 0 <= y < 83 and before[y, x, 3] == 255
rim = lambda x, y: not all(inside(x + u, y + v) for u, v in ((1, 0), (-1, 0), (0, 1), (0, -1)))
def put(x, y, c):
    if inside(x, y) and not rim(x, y): m[y, x, :3] = px(c)
for y, (x0, text) in ROWS.items():
    for x, c in enumerate(text, x0):
        if c != '.': put(x, y, c)
def line(points):                                        # one square per row through (x, y) px of the design
    p = [((x - 475) / 21.84, (y - 130) / 22.3) for x, y in points]; ys = [q[1] for q in p]
    for r in range(int(ys[0]), int(ys[-1]) + 1): yield int(np.interp(r + .5, ys, [q[0] for q in p])), r
for k, (x, y) in enumerate(line([(876, 620), (915, 700), (946, 800), (960, 950), (952, 1100), (939, 1250), (912, 1400), (906, 1435)])): put(x, y, 'G' if k % 7 else 'g')
for x, y in [q for part in ([(1125, 640), (1179, 800), (1190, 950)], [(1240, 1190), (1249, 1300), (1262, 1400)]) for q in line(part)]: put(x, y, 'G')
def rod(a, b, x0, x1, paint):                            # a slanting rod: every square of columns x0 to x1 by its distance from the axis
    (ax_, ay_), (bx, by) = a, b; n = np.hypot(bx - ax_, by - ay_)
    for x in range(x0, x1 + 1):
        for y in range(83):
            t = ((x + .5 - ax_) * (bx - ax_) + (y + .5 - ay_) * (by - ay_)) / n; q = ((y + .5 - ay_) * (bx - ax_) - (x + .5 - ax_) * (by - ay_)) / n
            if abs(q) < 1.75 and 0 <= t <= n: c = paint(t, q, n); c and put(x, y, c)
rod((39.8, 36.9), (49.4, 31.0), 40, 49, lambda t, q, n: ('G' if q < .2 else 'g') if n - t < 2.4 else ('d' if abs(q) < .6 and int(t / 1.25) % 2 else 'C' if q < .7 else 'c'))
rod((1.2, 60.4), (12.6, 51.6), 0, 12, lambda t, q, n: ('G' if q < .5 else 'g') if t < 3 else 'R' if q < -.3 else 'r' if q < .9 else 'k')
rod((31.8, 43.2), (35.2, 40.6), 31, 34, lambda t, q, n: 'R' if q < -.3 else 'r' if q < .9 else 'k')
for y, x in np.argwhere((m != before).any(-1)): ref[(y + ay) * cell:(y + ay + 1) * cell, (x + ax) * cell:(x + ax + 1) * cell] = m[y, x, :3]
Image.fromarray(m, 'RGBA').save(req / 'master.png'); Image.fromarray(ref, 'RGB').save(req / 'reference.png'); up.write_bytes((req / 'reference.png').read_bytes())
R['master']['sha256'] = hashlib.sha256((req / 'master.png').read_bytes()).hexdigest(); R['eyesPainted'] = 'requests/samurai-ruler_eyes.py'; (req / 'request.json').write_text(json.dumps(R, ensure_ascii=False, indent=2) + '\n'); print('squares changed', int((m != before).any(-1).sum()))
