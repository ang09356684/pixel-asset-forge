"""A block figure with a weapon in five poses, for an enemy or a player with no old picture and no drawings yet: only to place the attack effect.
Never a master, never sent to Flow, never imported. Writes attack.png, idle.png, manifest.json and look.png (4x, open it); for a player hurt.png too.

usage: fx_standin.py <slug> [--side enemy|player] [--height 72] [--fist x,y] [--angle 8] [--length 28] [--head 9] [--style melee|cast] [--ramp arcane]
                     [--pose name=x,y,angle[,lean[,drop]]]... [--frames name:ms,...] [--event name=ms]... [--out <dir>]
                     default dir: review/<slug>-fx/standin
  --side     player: he faces right, and every action is cut to what is drawn, as the importer cuts it
  --height   body height in cells: the row the slug will have in the game
  --fist     the fist at the hit, cells from the middle of the feet: x (an enemy faces left: negative = in front; a player: positive), y above the ground
  --angle    where the weapon points from the fist at the hit, degrees: 0 = forward, 90 = down, -90 = up
  --length   weapon from end to end, cells (0 = no weapon: the tip is the fist)
  --head     half width of the weapon's head, cells (axe, hammer, anchor: large; sword, spear: 2)
  --style    melee, or cast (the light then starts at the end of the weapon; --ramp = its colour)
  --pose     replaces one of master, raise, windup, strike, follow, or adds one under a new name: the same three numbers, how far the upper body
             leans forward, and how many cells lower the head is (a crouch)
  --frames   the attack, one pose after the other with its ms; a pose may come twice. The hit is where the first `strike` begins, or --event hit=
             (without it: master:60,raise:110,windup:260,strike:100,follow:170,master:90)
  --event    one more event, at the beginning of a frame: dash=260, sheathe=660
"""
import argparse, json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('slug'); ap.add_argument('--height', type=int, default=72); ap.add_argument('--fist'); ap.add_argument('--angle', type=float)
ap.add_argument('--length', type=float, default=28); ap.add_argument('--head', type=float, default=9)
ap.add_argument('--style', choices=['melee', 'cast'], default='melee'); ap.add_argument('--ramp', default='arcane')
ap.add_argument('--pose', action='append', default=[]); ap.add_argument('--out')
ap.add_argument('--side', choices=['enemy', 'player'], default='enemy'); ap.add_argument('--frames'); ap.add_argument('--event', action='append', default=[])
a = ap.parse_args(); player = a.side == 'player'; ahead = -1 if player else 1   # everything below is drawn facing left, a player is turned round at the end
D = Path(a.out) if a.out else Path(__file__).resolve().parent.parent / f'review/{a.slug}-fx/standin'
D.mkdir(parents=True, exist_ok=True)

h = a.height; k = h / 72                    # the body below is written for 72 rows
W, H, AX, AY = 600, 400, 300, 390           # a large canvas, cut to what is drawn at the end
S = 4                                       # drawn four times as large, every fourth pixel is taken
C = dict(coat='#2f7f86', dark='#1d5560', hat='#3f2a22', skin='#c98d62', sash='#d2553a', boot='#6b4326', glove='#d2a66f', iron='#8d9db0', wood='#8a5a30', line='#1e130f')
strike = [float(v) * f for v, f in zip(a.fist.split(','), (ahead, 1))] if a.fist else [-0.44 * h, 0.67 * h]
angle = a.angle if a.angle is not None else (8 if a.style == 'melee' else -20)
POSES = {  # fist x, fist y, angle, lean of the upper body
    'master': (-0.29 * h, 0.46 * h, 90 if a.style == 'melee' else -90, 0), 'raise': (-0.31 * h, 0.64 * h, -70, 0), 'windup': (-0.18 * h, 0.83 * h, -140 if a.style == 'melee' else -90, -2),
    'strike': (strike[0], strike[1], angle, 5), 'follow': (strike[0] * 0.9, strike[1] * 0.65, angle + 37, 5)}
for p in a.pose:
    name, v = p.split('='); v = [float(n) for n in v.split(',')]
    if not 3 <= len(v) <= 5: ap.error(f'--pose {p}: x,y,angle[,lean[,drop]]')
    v[0] *= ahead
    POSES[name] = (*v, *(POSES.get(name, (0, 0, 0, 0))[len(v):4]))

def figure(fx, fy, deg, lean, drop=0):
    low = 1 - drop / h                      # a crouch: the body is pressed together, the arm and the weapon are where they were asked for
    body, arm = Image.new('RGBA', (W * S, H * S)), Image.new('RGBA', (W * S, H * S))
    P = lambda x, y: ((AX + x) * S, (AY - y) * S)
    def poly(im, pts, c, f=1.0): ImageDraw.Draw(im).polygon([P(x * f, y * f * (low if im is body else 1)) for x, y in pts], fill=C[c], outline=C['line'], width=S)
    s = lean
    for x in (-11, 3): poly(body, [(x, 20), (x + 8, 20), (x + 8, 0), (x - 3, 0), (x - 3, 3), (x, 5)], 'boot', k)
    poly(body, [(-9 - s, 52), (8 - s, 52), (11, 36), (14, 14), (-13, 14), (-10, 36)], 'coat', k); poly(body, [(3 - s, 52), (8 - s, 52), (11, 36), (14, 14), (6, 14)], 'dark', k)
    poly(body, [(-11, 36), (11, 36), (11, 31), (-11, 31)], 'sash', k)
    poly(body, [(-12 - s, 66), (5 - s, 66), (6 - s, 53), (-3 - s, 51), (-11 - s, 54)], 'skin', k)
    for x in (-10, -5): ImageDraw.Draw(body).rectangle([*P((x - s) * k, 62 * k * low), *P((x + 1 - s) * k, 60 * k * low)], fill=C['line'])
    poly(body, [(-18 - s, 65), (-12 - s, 71), (0 - s, 72), (9 - s, 69), (13 - s, 63)], 'hat', k)
    r = math.radians(deg); ux, uy = -math.cos(r), -math.sin(r); vx, vy = -uy, ux
    Q = lambda along, off: (fx + ux * along + vx * off, fy + uy * along + vy * off)
    end = a.length * 0.82                   # the fist is a fifth of the way from the back end
    if a.length:
        poly(arm, [Q(end - a.length, -1.5), Q(end - a.length, 1.5), Q(end, 1.5), Q(end, -1.5)], 'iron')
        poly(arm, [Q(end - min(10, a.length / 2), -a.head), Q(end - min(10, a.length / 2), a.head), Q(end - 3, a.head * 0.7), Q(end, 0), Q(end - 3, -a.head * 0.7)], 'iron')
        poly(arm, [Q(-3, -4), Q(-3, 4), Q(-1, 4), Q(-1, -4)], 'wood')
    x0, y0 = (-7 - s) * k, 48 * k
    poly(body, [(x0, y0 + 3), (fx + 2, (fy + 3) / low), (fx + 2, (fy - 2) / low), (x0 + 2, y0 - 6)], 'coat')
    poly(arm, [(fx - 3, fy + 3), (fx + 3, fy + 3), (fx + 3, fy - 3), (fx - 3, fy - 3)], 'glove')
    body.alpha_composite(arm)
    tip = Q(end, 0) if a.length else (fx, fy)
    body, arm, tip = body.resize((W, H), 0), arm.resize((W, H), 0), (AX + tip[0], AY - tip[1])
    if player: body, arm, tip = body.transpose(0), arm.transpose(0), (W - 1 - tip[0], tip[1])     # the feet stay: they are in the middle of the canvas
    return body, arm, tip

FR = [('master', 60), ('raise', 110), ('windup', 260), ('strike', 100), ('follow', 170), ('master', 90)]
if a.frames: FR = [(n, int(m)) for n, m in (f.split(':') for f in a.frames.split(','))]
MS = [m for _, m in FR]; starts = [sum(MS[:i]) for i in range(len(MS))]
for n, _ in FR:
    if n not in POSES: ap.error(f'no pose {n}: {", ".join(POSES)}')
extra = {n: int(m) for n, m in (e.split('=') for e in a.event)}
if 'hit' not in extra and 'strike' not in [n for n, _ in FR]: ap.error('--frames without strike: give --event hit=<ms>')
hit_ms = extra.pop('hit', None); hit_ms = starts[[n for n, _ in FR].index('strike')] if hit_ms is None else hit_ms
for n, m in (('hit', hit_ms), *extra.items()):
    if m not in starts: ap.error(f'the event {n} at {m} ms: no frame begins there ({", ".join(map(str, starts))})')
hf = starts.index(hit_ms)
drawn = {n: figure(*v) for n, v in POSES.items()}
def cell(names):                            # what these drawings need: x0, y0, x1, y1 on the canvas
    boxes, m = [drawn[n][0].getbbox() for n in names], 0 if player else 2
    return min(b[0] for b in boxes) - m, min(b[1] for b in boxes) - 2, max(b[2] for b in boxes) + m, max(AY + (0 if player else 2), max(b[3] for b in boxes))
x0, y0, x1, y1 = cell([n for n, _ in FR] if player else drawn)
cw, ch, ax, ay = x1 - x0, y1 - y0, AX - x0, AY - y0
cols = 3 if len(FR) <= 6 else 4
at = Image.new('RGBA', (cw * cols, ch * -(-len(FR) // cols))); ends = []
for i, (n, _) in enumerate(FR):
    im, _, t = drawn[n]; at.paste(im.crop((x0, y0, x1, y1)), (i % cols * cw, i // cols * ch))
    ends.append([min(max(round(t[0]) - x0, 0), cw - 1), min(max(round(t[1]) - y0, 0), ch - 1)])
at.save(D / 'attack.png'); still = cell(['master']) if player else (x0, y0, x1, y1)
for f in ('idle', 'hurt') if player else ('idle',): drawn['master'][0].crop(still).save(D / f'{f}.png')
hit = np.argwhere(np.array(drawn[FR[hf][0]][1].crop((x0, y0, x1, y1)))[..., 3] > 0)
front = int(hit[:, 1].max() if player else hit[:, 1].min()); tip = [front, int(np.median(hit[hit[:, 1] == front][:, 0]))]

act = lambda f, col, n, ms, loop, ev, c=(x0, y0, x1, y1): {'image': f, 'cell': [c[2] - c[0], c[3] - c[1]], 'columns': col, 'frames': n, 'durationsMs': ms, 'anchor': [AX - c[0], AY - c[1]], 'loop': loop, 'events': ev, 'source': 'stand-in'}
events = [{'name': 'hit', 'atMs': hit_ms, 'frame': hf}]
if a.style == 'cast': events.insert(0, {'name': 'cast_start', 'atMs': extra.pop('cast_start', starts[max(0, hf - 1)]), 'frame': max(0, hf - 1)})
events = sorted(events + [{'name': n, 'atMs': m, 'frame': starts.index(m)} for n, m in extra.items()], key=lambda e: e['atMs'])
man = {'schema': 'math-grid.pixel-sprite.v2', 'slug': a.slug, 'side': a.side, 'facing': 'right' if player else 'left', 'bodyHeightRows': h,
       'actions': {'attack': act('attack.png', cols, len(FR), MS, False, events), 'idle': act('idle.png', 1, 1, [700], True, [], still)},
       'projectile': None, 'attackStyle': a.style}
if player: man['actions']['hurt'] = act('hurt.png', 1, 1, [300], False, [], still)
else: man['walk'] = {'cellsPerCycle': round(44 * k), 'note': 'guess, there is no clip yet'}
reach = tip[0] - ax if player else ax - tip[0]
if a.style == 'melee':
    man['melee'] = {'hitFrame': hf, 'tip': tip, 'reach': reach, 'bladeTips': {str(i): tip if i == hf else ends[i] for i in (hf - 1, hf, hf + 1) if 0 <= i < len(FR)}}
    print('tip', tip, 'reach', reach, 'hit', hit_ms)
else:
    man['cast'] = {'emitters': ends, 'ramp': a.ramp}
    print('emitters', ends, 'cast_start', events[0]['atMs'], 'hit', hit_ms)
(D / 'manifest.json').write_text(json.dumps(man, indent=1))
look = Image.new('RGBA', at.size, '#707682'); look.alpha_composite(at); look.resize((at.width * 4, at.height * 4), 0).save(D / 'look.png')
print(D)
