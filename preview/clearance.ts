// casters on all 24 enemies, both phones: the charged figure and the drawing against the enemy, the top of the stage, the own face
import { atlas } from './stage_sim'; import { players } from './face_measure'; import { playerScene } from './player_scene';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { actionBox, enemyScaleOf, playerScaleFor } from '../src/pixel/layout';
import type { PixelAction } from '../src/pixel/manifest';
const who = process.argv.slice(2).filter((x) => x !== '--')[0]; const p = PIXEL_PLAYERS[who];
const solid = (a: PixelAction, f: number) => { const s = atlas(a.url), [w, h] = a.cell; return (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && s.data[((Math.floor(f / a.columns) * h + y) * s.width + (f % a.columns) * w + x) * 4 + 3] > 0; };
const face = players.find((x) => x.slug === who)!.box; const ia = p.actions.idle.anchor;
const out: { m: number; s: string }[] = []; let top = 99, faceMost = 0, faceAt = '';
for (const e of Object.keys(PIXEL_ENEMIES)) for (const W of [307, 335]) {
  const k = playerScaleFor(e as never), a = playerScene(who, e, { stageW: W, dpr: 1, scale: k }), en = PIXEL_ENEMIES[e], es = enemyScaleOf(en), id = en.actions.idle;
  const eb = actionBox(id, es, a.feet.enemy, a.feet.y, false); const body: boolean[][] = [];
  for (let y = 0; y < 185; y++) { body[y] = []; for (let x = 0; x < W + 60; x++) body[y][x] = Array.from({ length: id.frames }, (_, f) => f).some((f) => solid(id, f)(Math.floor((x - eb.left) / es), Math.floor((y - eb.top) / es))); }
  // nearest distance to the right on the same row, CSS px; negative = that many covered
  const gap = (cells: [number, number][]) => { let g = 999, on = 0; for (const [x, y] of cells) { if (y < 0 || y >= 185) continue; if (body[y][x]) on++; else for (let d = 0; d < g && x + d < W; d++) if (body[y][x + d]) { g = d; break; } } return on ? -on : g; };
  const fx: [number, number][] = [], drawing: [number, number][] = [];
  for (let t = a.hitMs - 380; t < a.hitMs; t += 20) { const l = a.layer(t); l.data.forEach((c, i) => { if (!c) return; const [x, y] = [a.frame.left + (i % l.width) * k, a.frame.top + Math.floor(i / l.width) * k]; for (let q = 0; q < k; q++) fx.push([Math.floor(x + q), Math.floor(y)]); top = Math.min(top, y); }); }
  for (let t = a.hitMs - 380; t < a.impactMs + 40; t += 8) { const d = a.drawing(t), l = a.layer(t); if (d.act !== p.actions.attack) continue; const [ax, ay] = [d.box.left + d.act.anchor[0] * k, d.box.top + d.act.anchor[1] * k]; let n = 0, all = 0; for (let y = face[1]; y < face[3]; y++) for (let x = face[0]; x < face[2]; x++) { all++; const [bx, by] = [Math.floor((ax + (x + .5 - ia[0]) * k - a.frame.left) / k), Math.floor((ay + (y + .5 - ia[1]) * k - a.frame.top) / k)]; if (l.data[by * l.width + bx]) n++; } if (n / all > faceMost) { faceMost = n / all; faceAt = `${e} ${W} h${t - a.hitMs}`; } }
  const d = a.drawing(a.hitMs - 20), on = solid(d.act, d.frame); for (let y = 0; y < d.act.cell[1]; y++) for (let x = 0; x < d.act.cell[0]; x++) if (on(x, y)) drawing.push([Math.floor(d.box.left + x * k + k - 1), Math.floor(d.box.top + y * k)]);
  const st: [number, number][] = [], pi = p.actions.idle, pb = actionBox(pi, k, a.feet.player, a.feet.y, false); for (let f = 0; f < pi.frames; f++) { const o = solid(pi, f); for (let y = 0; y < pi.cell[1]; y++) for (let x = 0; x < pi.cell[0]; x++) if (o(x, y)) st.push([Math.floor(pb.left + x * k + k - 1), Math.floor(pb.top + y * k)]); }
  const [g, h] = [gap(fx), gap(drawing)]; out.push({ m: g, s: `${e.padEnd(19)}${W} foot ${a.feet.player} figure ${g} drawing ${h} standing ${gap(st)}` });
}
out.sort((a, b) => a.m - b.m).slice(0, 12).forEach((o) => console.log(o.s)); console.log('px to the enemy (negative: that many on it). figure top', top, 'px from the top of the stage; own face covered', Math.round(faceMost * 100), '%', faceAt, 'face', face.join(','));
