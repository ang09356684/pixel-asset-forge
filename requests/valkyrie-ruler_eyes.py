"""valkyrie: both eyes painted into the ruler of a master request that was prepared and not sent (the reduction to 83 rows drops the far eye).
Each eye: a dark lid, one square of white, blue two squares tall; skin round it. Only squares of the face change, the size and the outline stay.
usage: valkyrie-ruler_eyes.py <request dir> <upload/...-ruler.png>"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
req, up = Path(sys.argv[1]), Path(sys.argv[2]); R = json.loads((req / 'request.json').read_text()); ax, ay = R['masterAt']; cell = R['cell'] if isinstance(R['cell'], int) else R['cell']['px']
W, B, D = (244, 240, 232), (58, 112, 168), (34, 24, 26)
m = np.asarray(Image.open(req / 'master.png').convert('RGBA')).copy(); ref = np.asarray(Image.open(req / 'reference.png').convert('RGB')).copy(); before = m.copy()
X, Y = 14 - ax, 40 - ay                                  # the face crop this was drawn on began at square (14, 40) of the ruler
S = tuple(int(v) for v in m[Y + 18, X + 16][:3])         # her skin
row = lambda r, **k: [(int(c[1:]), r, v) for c, v in k.items()]
cells = row(14, c12=D, c13=D, c14=D, c15=S, c16=S, c17=D, c18=D, c19=S) + row(15, c12=W, c13=B, c14=B, c15=S, c16=S, c17=W, c18=B, c19=S) + row(16, c12=W, c13=B, c14=B, c15=S, c16=S, c17=W, c18=B, c19=S)
for c, r, v in cells:
    x, y = X + c, Y + r; assert m[y, x, 3] == 255, (c, r); m[y, x, :3] = v; ref[(y + ay) * cell:(y + ay + 1) * cell, (x + ax) * cell:(x + ax + 1) * cell] = v
Image.fromarray(m, 'RGBA').save(req / 'master.png'); Image.fromarray(ref, 'RGB').save(req / 'reference.png'); up.write_bytes((req / 'reference.png').read_bytes())
R['master']['sha256'] = hashlib.sha256((req / 'master.png').read_bytes()).hexdigest(); R['eyesPainted'] = 'requests/valkyrie-ruler_eyes.py'; (req / 'request.json').write_text(json.dumps(R, ensure_ascii=False, indent=2) + '\n'); print('squares changed', int((m != before).any(-1).sum()), 'size', m.shape[1], m.shape[0])
