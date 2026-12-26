"""martial_artist: the ruler of a master request that was prepared and not sent, repaired by hand (the reduction to 83 rows melted eyebrows and eyes into one bar, dropped the amber, the mouth and most of the gap behind the rear arm).
Face: a row of skin under the headband, thin eyebrows that slope to the nose, both eyes two squares tall, the shadow of the nose, the mouth. Arm: the gap to the jacket is 5 squares wide and 4 high.
usage: martial_artist-ruler_eyes.py <request dir> <upload/...-ruler.png>      columns and rows: squares of the 68x82 ruler"""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
req, up = Path(sys.argv[1]), Path(sys.argv[2]); R = json.loads((req / 'request.json').read_text()); ax, ay = R['masterAt']; cell = R['cell'] if isinstance(R['cell'], int) else R['cell']['px']
m = np.asarray(Image.open(req / 'master.png').convert('RGBA')).copy(); ref = np.asarray(Image.open(req / 'reference.png').convert('RGB')).copy(); before = m.copy(); assert m.shape[:2] == (82, 68), m.shape; KEY = tuple(int(v) for v in ref[4, -4])
C = {'D': '3b2416', 'S': 'f4b079', 's': 'e79d68', 't': 'd58759', 'n': 'c0744e', 'W': 'f4f0e8', 'P': '5a3722', 'A': '995b27', 'm': '7b4e31', 'O': '1e130f'}
FACE = {9: (29, 'tsssSSSSSs'), 10: (29, 'tDDDSSSSSDs'), 11: (29, 'ttDDDDSDDDs'), 12: (29, 'tttWPASSWPs'), 13: (29, 'tttWAASSWAs'), 15: (36, 'tnn'), 17: (34, 'mmmm')}
ARM = {32: (19, '..O'), 33: (18, '...O'), 34: (17, '....O'), 35: (16, '.....O'), 36: (20, 'O')}
for y, (x0, text) in {**FACE, **ARM}.items():
    for x, c in enumerate(text, x0):
        assert m[y, x, 3] == 255 or y in ARM, (x, y); v = KEY if c == '.' else tuple(int(C[c][i:i + 2], 16) for i in (0, 2, 4)); m[y, x] = (0, 0, 0, 0) if c == '.' else v + (255,); ref[(y + ay) * cell:(y + ay + 1) * cell, (x + ax) * cell:(x + ax + 1) * cell] = v
Image.fromarray(m, 'RGBA').save(req / 'master.png'); Image.fromarray(ref, 'RGB').save(req / 'reference.png'); up.write_bytes((req / 'reference.png').read_bytes())
R['master']['sha256'] = hashlib.sha256((req / 'master.png').read_bytes()).hexdigest(); R['eyesPainted'] = 'requests/martial_artist-ruler_eyes.py'; (req / 'request.json').write_text(json.dumps(R, ensure_ascii=False, indent=2) + '\n'); print('squares changed', int((m != before).any(-1).sum()), 'key', KEY)
