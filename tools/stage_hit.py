#!/usr/bin/env python3
"""Does the enemy walk up to every player, and where does his blow land? With his REAL pictures, on the 390 (335 px) and 360 (307 px) stage, before anything is exported.

  PY=.venv/bin/python      (run from the root of the repository)
  $PY tools/stage_hit.py <slug> [--stride N] [--right R] [--weapon C] [--player-scale 1.5|2] [--strides 30-60] [--picture]

What it uses
  stand, raise, windup, strike, follow   sprites/<slug>[-<pose>]/ placed by the master as compose_frames does (json: masterAt); a pose that does not exist yet is left out
  hit point      the front-most cell of the strike picture (the pose with "event": "hit" in the spec), as tools/export_sprite.py writes it into the manifest (melee.reach); --inset N = N cells behind it
                 (only to try: the importer has no such option, so the game would not do it)
  walk drawing   sets/<slug>-px/walk (the box around all drawings). Before there is a walk, or to try another width: --right = cells to the right of the anchor
  stride         --stride, or --walk-stride of the spec (game.extraArgs), or the one in the game when he is in it already
  player scale   layout.ts: 1.5 when the slug is in LARGE_ENEMIES, else 2; --player-scale for an enemy that is not in the list yet. Without it, a big enemy (82 rows or more, or a rider)
                 that is not in the game yet gets a warning before and after the table: the numbers for 2x say nothing about 1.5x
  weapon         --weapon C = the C front-most cells of the strike picture are the weapon (ball, blade, hand); default: up to 6 cells behind poses.strike.tip of the spec
Placing and walking = layout.ts / walk.ts of the game, run by node (tools/stage_mock.py). Output: numbers; with --picture review/<slug>/stage-hit.png
  walks up (steps, each against the stride, px in front of the middle of the body)   steps against each player
  DOES NOT WALK ... needs +N px     how much further right he would have to stand: the line for REACH_EXTRA_PX in walk.ts, and what the right edge of the stage would then cut off
  stands +N px further right        he has such a line already (only against the players he could not reach otherwise)
"""
import argparse, json, re, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(F / 'tools'))
import stage_draw as O
import stage_mock as M

WIDTHS = ((335, '390'), (307, '360')); POSES = ('raise', 'windup', 'strike', 'follow')
NODE = (O.NODE.replace("const W = q.width", "const all = [];\nfor (const stride of q.strides) {\nq.stride = stride;\nconst W = q.width")
        .replace("console.log(JSON.stringify(out));", "all.push(out);\n}\nconsole.log(JSON.stringify(all));"))
assert 'q.strides' in NODE and 'all.push' in NODE and 'q.pscale' in NODE
SLUG = ['']                                                              # the enemy pictures() read last: layout.ts and walk.ts let some of them stand further right


def players():
    return [d.name for d in sorted((M.READY / 'player').iterdir()) if (d / 'manifest.json').is_file()]


def player_scale(slug):
    t = (M.GAME / 'pixel/layout.ts').read_text()
    large = re.search(r"LARGE_ENEMIES[^=]*=\s*new Set<EnemyType>\(\[(.*?)\]", t, re.S).group(1)
    return (float(re.search(r'PLAYER_SCALE_VS_LARGE\s*=\s*([\d.]+)', t).group(1)), True) if f"'{slug}'" in large else (2.0, False)


def scale_warning(slug, rows, spec):
    """Is he as big as the ones in LARGE_ENEMIES, and nobody has said yet which player scale he gets? (naga has 86 rows and is not in the list, but she is in the game: decided)"""
    if (M.READY / f'enemy/{slug}/manifest.json').exists(): return ''
    why = f'{rows} rows' if rows >= 82 else 'a rider' if re.search(r'\b(riding|rider|horseman|horsewoman|mounted)\b', spec.get('subject', '')) else ''
    return why and f"{'!' * 100}\n!!! {slug}: {why}, but NOT in LARGE_ENEMIES of layout.ts: this table is for a player at 2x.\n!!! Large enemies meet a player at 1.5x. Run it again with --player-scale 1.5 (or --player-scale 2 when he is not to be a large one).\n{'!' * 100}"


def hit_pose(spec):
    return next((f['pose'] for f in spec.get('actions', {}).get('attack', {}).get('frames', []) if f.get('event') == 'hit' and 'pose' in f), 'strike')


def pictures(slug, right=None):
    """{name: (picture, anchor)}, the spec, where the walk drawing comes from"""
    SLUG[0] = slug; d = F / f'sprites/{slug}'; ax, ay = json.loads((d / f'{slug}.json').read_text())['anchor']; m = Image.open(d / f'{slug}.png').convert('RGBA'); P = {'stand': (m, (ax, ay))}; spec = json.loads((F / f'specs/{slug}.json').read_text()); hit = hit_pose(spec)
    for n in POSES + (('landed',) if hit != 'strike' else ()):               # the drawing the heart is lost on is `strike` here, whatever its name; ogre: `swing`, and his `strike` comes after it
        k = {'strike': hit, 'landed': 'strike'}.get(n, n); q = F / f'sprites/{slug}-{k}/{slug}-{k}.png'
        if q.exists():
            mx, my = json.loads(q.with_suffix('.json').read_text())['masterAt']; P[n] = (Image.open(q).convert('RGBA'), (ax + mx, ay + my))
    w = F / f'sets/{slug}-px/walk'
    if right is None and (w / 'motion.json').exists():
        c = M.action_cell(w); P['walk'] = (c['image'], tuple(c['anchor'])); wide = Image.new('RGBA', tuple(c['cell'])); wide.paste(c['image'], (0, 0)); P['walk'] = (wide, tuple(c['anchor'])); src = 'the built walk'
    elif right is not None:
        i = Image.new('RGBA', (int(np.ceil(ax + right)), m.height)); i.paste(m.crop((0, 0, min(m.width, i.width), m.height)), (0, 0)); P['walk'] = (i, (ax, ay)); src = '--right'
    else:
        raise SystemExit('no walk yet: its reach to the right decides where he may stand. Give --right (cells right of the anchor).')
    return P, spec, src


def node(P, W, player, strides, rows, ps, tip):
    m, _, _ = O.sheet('player', player, 'idle')
    q = {'game': str(M.GAME), 'width': W, 'height': O.SH, 'pscale': ps, 'player': m, 'reach': P['strike'][1][0] - tip, 'stride': 0, 'strides': list(strides), 'walkMs': [125] * 10,
         'enemy': {'slug': SLUG[0], 'bodyHeightRows': rows, 'facing': 'left', 'actions': {n: {'cell': [i.width, i.height], 'anchor': list(a)} for n, (i, a) in P.items()}}}
    return json.loads(subprocess.run(['node', '--no-warnings', '--experimental-strip-types', '--input-type=module', '-e', NODE, json.dumps(q)], capture_output=True, text=True, check=True).stdout)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('slug'); ap.add_argument('--stride', type=float); ap.add_argument('--right', type=float); ap.add_argument('--weapon', type=int); ap.add_argument('--inset', type=float, default=0); ap.add_argument('--player-scale', type=float); ap.add_argument('--strides', default='30-60'); ap.add_argument('--picture', action='store_true'); o = ap.parse_args()
    P, spec, src = pictures(o.slug, o.right)
    if 'game' not in spec: print(f"  specs/{o.slug}.json has no `game`: the defaults are used (no --walk-stride); add \"game\": {{\"style\": \"melee\"}}, references/03-skeletons.md")
    x = spec.get('game', {}).get('extraArgs', []); stride = o.stride or (float(x[x.index('--walk-stride') + 1]) if '--walk-stride' in x else None); g = M.READY / f'enemy/{o.slug}/manifest.json'
    if stride is None and g.exists(): stride = json.loads(g.read_text()).get('walk', {}).get('cellsPerCycle')
    if stride is None: raise SystemExit('no stride: give --stride, or --walk-stride in game.extraArgs of the spec')
    if 'strike' not in P: raise SystemExit('no strike picture yet')
    ps, listed = player_scale(o.slug); ps = o.player_scale or ps; rows = P['stand'][0].height; tip = o.inset; c = o.weapon or spec['poses'][hit_pose(spec)].get('tip', [0])[0] + 6; im, an = P['strike']; on = O.on
    a = np.array(im)[..., 3] > 0; r = np.where(a[:, :c].any(1))[0]; lo, hi = int(str(o.strides).split('-')[0]), int(str(o.strides).split('-')[-1]); wi, wa = P['walk']
    warn = '' if listed or o.player_scale else scale_warning(o.slug, rows, spec)
    if warn: print(warn)
    print(f"{o.slug}: {rows} rows, player {ps:g}x{'' if listed or ps == 2 else '   <-- NOT in LARGE_ENEMIES of layout.ts yet: the game would show him 2x'} | pictures {sorted(P)}, walk from {src}: {wi.width - wa[0]:.1f} cells right of the anchor | stride {stride:g}")
    print(f"strike: hit point = the front-most cell{f' + {tip:g} cells inward (not possible in the game)' if tip else ''}, reach {an[0] - tip:g}; weapon = the first {c} columns, rows {r[0]}-{r[-1]}, {an[1] - r[-1] - 1:g}-{an[1] - r[0]:g} cells above the ground")
    if o.right is None and wi.height != rows: print('   (the walk cell is', wi.height, 'rows)')
    got, bad = {}, []; G = O.UPROOM + O.FOOT
    for W, phone in WIDTHS:
        for p in players():
            R = node(P, W, p, [stride] + list(range(lo, hi + 1)), rows, ps, tip); z = R[0]; ok = [k for k, v in zip(range(lo, hi + 1), R[1:]) if v['steps']]; _, A, pi = O.sheet('player', p, 'idle')
            pl = O.layer(W, pi, A['anchor'], z['playerFootX'], ps); x0 = z['startFootX'] + z.get('startMovedPx', 0); at = lambda n, foot: O.layer(W, *P[n], foot, z['scale'])
            e = {'start': at('stand', x0), 'stop': at('stand', z['contactFootX']), 'hit': at('strike', z['contactFootX'])}; q = on(pl); h = on(e['hit']); ys, xs = np.where(q); tall = G - ys.min(); front = int(round(z['contactFootX'] - an[0] * z['scale']))
            w = h.copy(); w[:, max(0, round(front + c * z['scale'])):] = False; t = w & q; got[W, p] = (z, pl, e); ty = np.where(t)[0]
            if not z['steps']: bad.append(f'{phone} {p}')
            off = lambda foot: 'cut off at the right edge: ' + ', '.join(f"{n} {max(0, int(np.ceil(foot + (i.width - v[0]) * z['scale'] - W)))} px" for n, (i, v) in P.items() if n in ('stand', 'walk'))
            more = f" | needs +{z['needPx']} px ({off(z['needFootX'])})" if z.get('needPx') else ' | no room to walk even 80 px further right' if not z['steps'] else f" | stands +{z['extraPx']} px further right ({off(x0)})" if z['extraPx'] else ''
            print(f"{phone} {p:11s} {'walks up' if z['steps'] else 'DOES NOT WALK'} (steps {z['steps']}, {' '.join(f'{v:.3f}' for v in z['ratios']) or '-'}, {z['inFrontPx']:.0f} px in front, {x0 - z['contactFootX']:.0f} px, largest stride {max(ok) if ok else '-'}{'+' if ok and max(ok) == hi else ''}) | "
                  + (f"weapon {xs.max() + 1 - front} px into him, {100 * (G - ty.max() - 1) / tall:.0f}-{100 * (G - ty.min()) / tall:.0f}% of his height" if t.any() else (f'DOES NOT REACH, gap {front - xs.max() - 1} px' if front > xs.max() else 'MISSES: the weapon is over or beside his body')) + f" | overlap standing at the stop {int((on(e['stop']) & q).sum())}, hit {int((h & q).sum())} px" + more)
    print('all players: walks up' if not bad else 'DOES NOT WALK UP: ' + ', '.join(bad))
    if warn: print(warn)
    if o.picture:
        L = players(); Z = 2; PH = (O.SH + O.UPROOM - O.CUT) * Z; f = ImageFont.truetype(O.FONT, 24); pic = Image.new('RGB', (len(L) * (335 * Z + 10) + 10, 4 * (PH + 40)), (24, 24, 30)); d = ImageDraw.Draw(pic); y = 0
        for W, phone in WIDTHS:
            for n, title in (('start', '起點'), ('hit', '命中')):
                for k, p in enumerate(L):
                    z, pl, e = got[W, p]; g = O.ground(W); g.alpha_composite(pl); g.alpha_composite(e[n]); g = g.crop((0, O.CUT, W, O.SH + O.UPROOM)).resize((W * Z, PH), 0); O.hud(g, W, Z); x = 10 + k * (335 * Z + 10); d.text((x + 4, y + 6), f'{phone} 寬，{p}：{title}', font=f, fill='white'); pic.paste(g.convert('RGB'), (x, y + 38))
                y += PH + 40
        out = F / f'review/{o.slug}/stage-hit.png'; out.parent.mkdir(parents=True, exist_ok=True); pic.save(out); print(out, pic.size)
    return 1 if bad else 0


if __name__ == '__main__': sys.exit(main())
