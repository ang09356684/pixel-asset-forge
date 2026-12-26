// A melee enemy's attack on the stage before its real drawings exist, without a browser: the stage, the players, the clock and the
// effects are the game's own (stage_sim.ts attackScene). Made from enemy-fx's ogre_smash.ts, for any enemy.
//   npx vite-node preview/preview_fx.ts -- <mode> <outDir> enemy=<slug> standin=<dir>[,<dir>] [player=archer] [stage=335]
//   strip [step=16] [from=-70] [to=460]   frames on one sheet     check   every player, both widths, eight seeds, in numbers (ends with "look:" when more than 60 % of the own weapon is covered: not a fault, look at the strip)
//   face [split=1]   how long the face is hidden, and by what     parts   the pieces for level2_sheets.py
//   weapon   how much of the enemy's own weapon or jaws is hidden, moment by moment (check has it in one number)
//   frames name=… [slow=1] [from= to=]   60 a second
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from './png.mjs';
import { FACES, headMoves, readStandins } from './previews'; // also reads the *_tables.ts
import { HUD } from './stage_edges';
import { LEAD_MS, OVERFLOW_TOP, STAGE_H, atlas, attackScene, blank, crop, paste, type Rgba } from './stage_sim';
import { cellToLayer } from '../src/pixel/attackStyle';
import { HURT_KNOCKBACK_STEPS, PIXEL_GROUND_PX, playerFootX, playerScaleFor } from '../src/pixel/layout';
import type { EnemyType } from '../src/enemyDefs';
import { PixelBuffer } from '../src/pixel/fx/index';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

const args = process.argv.slice(2).filter((a) => a !== '--');
const [mode, outArg] = args.filter((a) => !a.includes('='));
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const OUT = path.resolve(outArg ?? '.');
fs.mkdirSync(OUT, { recursive: true });
const save = (file: string, p: Rgba) => fs.writeFileSync(path.join(OUT, file), encodePng(p.width, p.height, p.data));

readStandins(opt.standin); // review/<slug>-fx/standin
const ENEMY = opt.enemy;

type Scene = ReturnType<typeof attackScene>;
const px = (a: Scene, p: { x: number; y: number }, dpr = 2) => ({ x: Math.round((a.frame.left + p.x * a.frame.scale) * dpr), y: Math.round((a.frame.top + OVERFLOW_TOP + p.y * a.frame.scale) * dpr) });

/** where the head of the idle drawing is in each hurt drawing */
const heads = new Map<string, ReturnType<typeof headMoves>>();
function hurtHeads(player: string): ReturnType<typeof headMoves> {
  const { idle, hurt } = PIXEL_PLAYERS[player].actions;
  if (!heads.has(player)) heads.set(player, hurt ? headMoves(idle, hurt, FACES[player]) : [{ dx: 0, dy: 0, off: 0 }]);
  return heads.get(player)!;
}

/** the effect alone on a bigger sheet: what falls outside the stage or on the HUD, and how much of the face (where the hurt drawing has it) it covers */
function measure(a: Scene, player: string, stageW: number, now: number, fx = a.fx) {
  const s = a.frame.scale;
  const M = 60;
  const b = new PixelBuffer(a.layerW + 2 * M, a.layerH + 2 * M);
  for (const f of fx) if (!f.isDone(now)) f.draw({ put: (x, y, c) => b.put(x + M, y + M, c) }, now);
  let outside = 0;
  const beyond: Record<string, number> = {}; // side -> how far past that edge (CSS px)
  let top = Infinity;
  const hud: Record<string, number> = {};
  for (let i = 0; i < b.data.length; i++) {
    if (!b.data[i]) continue;
    const x = a.frame.left + ((i % b.width) - M) * s;
    const y = a.frame.top + (Math.floor(i / b.width) - M) * s;
    top = Math.min(top, y);
    const past = Object.entries({ left: -x, right: x + s - stageW, top: -OVERFLOW_TOP - y, bottom: y + s - STAGE_H }).filter(([, d]) => d > 0);
    for (const [side, d] of past) beyond[side] = Math.max(beyond[side] ?? 0, d);
    if (past.length) outside++;
    for (const [n, [x0, y0, x1, y1]] of Object.entries(HUD[stageW])) if (x < x1 && x + s > x0 && y < y1 && y + s > y0) hud[n] = (hud[n] ?? 0) + 1;
  }
  const k = playerScaleFor(ENEMY as EnemyType);
  const idle = PIXEL_PLAYERS[player].actions.idle;
  let left = playerFootX(stageW, 0.14, idle, k, false) - idle.anchor[0] * k;
  let up = STAGE_H - PIXEL_GROUND_PX - idle.anchor[1] * k;
  const hurt = PIXEL_PLAYERS[player].actions.hurt;
  const since = now - a.impactMs;
  if (hurt && since >= 0 && since < hurt.totalMs) {
    const { dx, dy } = hurtHeads(player)[hurt.startsMs.findLastIndex((ms) => since >= ms)];
    left += (dx - ([...HURT_KNOCKBACK_STEPS].reverse().find(([ms]) => since >= ms)?.[1] ?? 0)) * k;
    up += dy * k;
  }
  const [fx0, fy0, fx1, fy1] = FACES[player];
  let [hid, face] = [0, 0];
  for (let y = up + fy0 * k; y < up + fy1 * k; y++) for (let x = left + fx0 * k; x < left + fx1 * k; x++) {
    face++;
    if (b.data[(Math.floor((y - a.frame.top) / s) + M) * b.width + Math.floor((x - a.frame.left) / s) + M]) hid++;
  }
  return { outside, beyond, top, hud, hid: hid / face, drawn: b.countDrawn() };
}

/**
 * the enemy's own weapon or jaws (layer pixels): what it has drawn within WEAPON cells of melee.tip, the point of the hit drawing that is
 * marked in forge's spec. Only for a melee enemy; the others hold nothing at the place where the effect is.
 */
const WEAPON = 16;
/** from here on check says "look" (in the game: 4 to 58 % for six walkers, 80 to 99 % for six whose weapon is inside their own effect) */
const WEAPON_LOOK = 0.6;
function weaponCells(a: Scene): { x: number; y: number }[] {
  const { melee, actions } = PIXEL_ENEMIES[ENEMY];
  if (!melee) return [];
  const { attack } = actions;
  const [w, h] = attack.cell;
  const f = attack.events.find((e) => e.name === 'hit')!.frame;
  const s = atlas(attack.url);
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (Math.hypot(x - melee.tip[0], y - melee.tip[1]) > WEAPON) continue;
    if (s.data[((Math.floor(f / attack.columns) * h + y) * s.width + (f % attack.columns) * w + x) * 4 + 3]) out.push(cellToLayer(a.enemyBox, a.frame, w, [x, y], false));
  }
  return out;
}
/** how long the hit drawing is on the screen (ms) */
const hitDrawingMs = (a: Scene) => a.enemy.actions.attack.durationsMs[a.enemy.actions.attack.events.find((e) => e.name === 'hit')!.frame];
/** how much of it the effect covers */
function weaponHidden(a: Scene, cells: readonly { x: number; y: number }[], now: number): number {
  const b = new PixelBuffer(a.layerW, a.layerH);
  for (const f of a.fx) if (!f.isDone(now)) f.draw(b, now);
  return cells.filter((c) => b.data[c.y * b.width + c.x]).length / (cells.length || 1);
}

const who = opt.player ?? 'archer';
const stageW = Number(opt.stage ?? 335);
if (mode === 'strip') {
  const a = attackScene(ENEMY, who, { stageW });
  const times: number[] = [];
  for (let t = Number(opt.from ?? -70); t <= Number(opt.to ?? 460); t += Number(opt.step ?? 16)) times.push(t);
  const cols = Number(opt.cols ?? 5);
  const [w, h] = [Number(opt.w ?? 400), 450];
  const sheet = blank(cols * (w + 6), Math.ceil(times.length / cols) * (h + 6), [255, 255, 255]);
  times.forEach((t, i) => paste(sheet, crop(a.render(a.hitMs + t), 0, 0, w, h), 0, 0, w, h, (i % cols) * (w + 6), Math.floor(i / cols) * (h + 6), 1));
  save(opt.file ?? `strip-${who}-${stageW}.png`, sheet);
  console.log(sheet.width, sheet.height, times.join(' '));
} else if (mode === 'check') {
  for (const W of [335, 307]) for (const p of Object.keys(PIXEL_PLAYERS)) {
    const r = { outside: 0, top: Infinity, hud: new Set<string>(), hidMs: 0, afterMs: 0, worst: 0, weapon: 0 };
    let armed = false;
    const beyond: Record<string, number> = {};
    let at = ''; // the moment with the most outside
    for (let seed = 1; seed <= 8; seed++) {
      const a = attackScene(ENEMY, p, { stageW: W, seed });
      let [hidMs, afterMs] = [0, 0];
      for (let t = a.hitMs - 70; t < a.hitMs + 460; t += 4) {
        const m = measure(a, p, W, t);
        if (m.outside > r.outside) [r.outside, at] = [m.outside, `${Math.round(t - a.hitMs)} ms after the hit, seed ${seed}`];
        for (const [side, d] of Object.entries(m.beyond)) beyond[side] = Math.max(beyond[side] ?? 0, d);
        r.top = Math.min(r.top, m.top);
        Object.keys(m.hud).forEach((n) => r.hud.add(n));
        r.worst = Math.max(r.worst, m.hid);
        if (m.hid > 0.25) hidMs += 4;
        if (m.hid > 0.25 && t >= a.hitMs + 60) afterMs += 4;
      }
      const cells = weaponCells(a);
      armed = cells.length > 0;
      const moments = Array.from({ length: Math.ceil(hitDrawingMs(a) / 4) }, (_, i) => weaponHidden(a, cells, a.hitMs + i * 4));
      r.weapon = Math.max(r.weapon, moments.reduce((n, v) => n + v, 0) / moments.length);
      r.hidMs = Math.max(r.hidMs, hidMs);
      r.afterMs = Math.max(r.afterMs, afterMs);
    }
    const where = r.outside ? ` (${Object.entries(beyond).map(([side, d]) => `${side} by ${Math.ceil(d)}`).join(', ')}; most at ${at})` : '';
    console.log(`${W} ${p.padEnd(11)} outside the stage ${r.outside} px${where}  top ${r.top}  HUD ${[...r.hud].join(',') || '-'}  face covered at most ${Math.round(r.worst * 100)} %, over 25 % for ${r.hidMs} ms (${r.afterMs} ms of it later than 60 ms after the hit)  own weapon covered ${armed ? `${Math.round(r.weapon * 100)} % of the hit drawing's time${r.weapon > WEAPON_LOOK ? '  look: is the weapon still seen?' : ''}` : '-'}`);
  }
} else if (mode === 'face') {
  // how much of the face is hidden, by the trail and by the blow, the worst of eight seeds, and since when it stays under a quarter
  const at = [-30, -15, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150];
  console.log(`${'ms after the hit'.padEnd(17)}${at.map((t) => String(t).padStart(5)).join('')}`);
  for (const W of [335, 307]) for (const p of Object.keys(PIXEL_PLAYERS)) {
    const scenes = Array.from({ length: 8 }, (_, i) => attackScene(ENEMY, p, { stageW: W, seed: i + 1 }));
    const worst = (t: number, pick: (a: Scene) => Scene['fx']) => Math.round(100 * Math.max(...scenes.map((a) => measure(a, p, W, a.hitMs + t, pick(a)).hid)));
    let free = -70;
    let sum = 0;
    for (let t = -70; t < 300; t += 2) {
      const w = worst(t, (a) => a.fx);
      sum += w * 2;
      if (w >= 25) free = t + 2;
    }
    const row = (n: string, pick: (a: Scene) => Scene['fx']) => console.log(`${n.padEnd(17)}${at.map((t) => String(worst(t, pick)).padStart(5)).join('')}`);
    row(`${W} ${p}`, (a) => a.fx);
    if (opt.split) (row('   trail', (a) => a.fx.slice(0, 1)), row('   blow', (a) => a.fx.slice(1)));
    console.log(`${' '.repeat(17)} under 25 % from ${free} ms on, ${Math.round(sum / 100)} face·ms`);
  }
} else if (mode === 'weapon') {
  const at = [-60, -40, -20, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90];
  for (const W of [335, 307]) for (const p of Object.keys(PIXEL_PLAYERS)) {
    const a = attackScene(ENEMY, p, { stageW: W, seed: 1 });
    const cells = weaponCells(a);
    const shown = hitDrawingMs(a);
    let [sum, n, seen] = [0, 0, 0];
    for (let t = 0; t < shown; t += 2) { const v = weaponHidden(a, cells, a.hitMs + t); sum += v; n++; if (v < 0.5) seen += 2; }
    console.log(`${ENEMY.padEnd(19)}${W} ${p.padEnd(12)}cells ${String(cells.length).padStart(3)}  ${at.map((t) => String(Math.round(100 * weaponHidden(a, cells, a.hitMs + t))).padStart(4)).join('')}   mean ${Math.round((100 * sum) / n)} %, under half for ${seen} of ${shown} ms`);
  }
} else if (mode === 'frames') {
  const a = attackScene(ENEMY, who, { stageW, look: opt.look === 'shared' ? 'shared' : 'own' });
  const slow = Number(opt.slow ?? 1);
  const from = a.hitMs + Number(opt.from ?? -a.hitMs);
  const to = a.hitMs + Number(opt.to ?? a.endMs - a.hitMs + 260);
  let k = 0;
  for (let t = from; t <= to; t += 1000 / 60 / slow) save(`${opt.name}-${String(k++).padStart(4, '0')}.png`, a.render(t));
  fs.writeFileSync(path.join(OUT, `${opt.name}.json`), JSON.stringify({ frames: k, hitFrame: Math.ceil(((a.impactMs - from) / 1000) * 60 * slow), stageW }));
  console.log(opt.name, k, 'lead', LEAD_MS);
} else if (mode === 'parts') {
  const info: Record<string, unknown> = {};
  const melee = opt.melee.split(',');
  const moments = [-2, 20, 60, 110, 170, 260];
  for (const n of melee) {
    const a = attackScene(n, 'archer', {});
    moments.forEach((t, i) => save(`${n}-${i}.png`, a.render(a.hitMs + t)));
    info[n] = { at: px(a, a.emitter), moments };
  }
  for (const W of [335, 307]) for (const p of Object.keys(PIXEL_PLAYERS)) {
    const a = attackScene(ENEMY, p, { stageW: W });
    [20, 110].forEach((t, i) => save(`real-${W}-${p}-${i}.png`, a.render(a.hitMs + t)));
  }
  fs.writeFileSync(path.join(OUT, 'parts.json'), JSON.stringify(info, null, 1));
} else {
  console.error('strip | check | face | weapon | parts | frames');
  process.exit(1);
}
