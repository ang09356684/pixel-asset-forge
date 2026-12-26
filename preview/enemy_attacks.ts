// Pictures of every enemy's own attack (enemyAttackFx.ts), without a browser.
//   npx vite-node preview/enemy_attacks.ts -- strip <outDir> [enemy ...]   every 16 ms, enlarged (for working on a look)
//   npx vite-node preview/enemy_attacks.ts -- frames <outDir> [enemy ...]  every 20 ms at DPR 2 (for the GIFs)
//   npx vite-node preview/enemy_attacks.ts -- parts <outDir>               the pieces for enemy_sheets.py
import fs from 'node:fs';
import path from 'node:path';
import './disk';
import { encodePng } from './png.mjs';
import { OVERFLOW_TOP, atlas, attackScene, blank, crop, paste, type Rgba } from './stage_sim';
import { ENEMY_ATTACK_FX } from '../src/pixel/enemyAttackFx';
import type { SpellCast } from '../src/pixel/fx/index';

const [mode, outArg, ...rest] = process.argv.slice(2).filter((a) => a !== '--');
const OUT = path.resolve(outArg ?? '.');
fs.mkdirSync(OUT, { recursive: true });
const names = rest.length ? rest.filter((r) => !r.includes('=')) : Object.keys(ENEMY_ATTACK_FX);
const opt = Object.fromEntries(rest.filter((r) => r.includes('=')).map((r) => r.split('=') as [string, string]));
const save = (file: string, p: Rgba) => fs.writeFileSync(path.join(OUT, file), encodePng(p.width, p.height, p.data));
const PLAYER = opt.player ?? 'archer';

if (mode === 'strip') {
  for (const n of names) {
    const a = attackScene(n, PLAYER, { dpr: 2, look: opt.look === 'shared' ? 'shared' : 'own' });
    const s = a.frame.scale * 2;
    const caster = a.castStartMs !== null;
    const px = (p: { x: number; y: number }) => ({ x: a.frame.left * 2 + p.x * s, y: (a.frame.top + OVERFLOW_TOP) * 2 + p.y * s });
    const step = Number(opt.step ?? 16);
    const cols = Number(opt.cols ?? 8);
    const cut = (from: number, to: number, c: { x: number; y: number }, half: number, file: string) => {
      const times: number[] = [];
      for (let t = from; t <= to; t += step) times.push(t);
      const w = Math.round(half * 2 * s);
      const W = Math.min(cols, times.length) * (w + 6);
      const sheet = blank(W, Math.ceil(times.length / cols) * (w + 6), [255, 255, 255]);
      times.forEach((t, i) => {
        const f = crop(a.render(t), c.x - w / 2, c.y - w / 2, w, w);
        paste(sheet, f, 0, 0, w, w, (i % cols) * (w + 6), Math.floor(i / cols) * (w + 6), 1);
      });
      save(file, sheet);
      console.log(file, sheet.width, sheet.height, `${from}..${to}`);
    };
    if (caster) {
      cut(a.castStartMs!, a.hitMs + 96, px(a.emitter), 22, `${n}-1-unfold.png`);
      cut(a.impactMs, a.impactMs + 416, px(a.target), 24, `${n}-3-impact.png`);
      const w = 460;
      const times: number[] = [];
      for (let t = a.hitMs + 96; t < a.impactMs + 32; t += step) times.push(t);
      const sheet = blank(3 * (w + 6), Math.ceil(times.length / 3) * 186, [255, 255, 255]);
      times.forEach((t, i) => paste(sheet, crop(a.render(t), 20, 100, w, 180), 0, 0, w, 180, (i % 3) * (w + 6), Math.floor(i / 3) * 186, 1));
      save(`${n}-2-flight.png`, sheet);
    } else cut(a.hitMs - 64, a.hitMs + 360, { x: px(a.emitter).x + 60, y: 250 }, 200 / s, `${n}-melee.png`);
  }
} else if (mode === 'frames') {
  const step = 20;
  let k = 0;
  const marks: string[] = [];
  for (const n of names) {
    const a = attackScene(n, PLAYER, { dpr: 2 });
    const from = k;
    for (let t = 0; t <= a.endMs + 240; t += step) save(`f${String(k++).padStart(4, '0')}.png`, a.render(t));
    marks.push(`${n} ${from} ${k - 1}`);
  }
  fs.writeFileSync(path.join(OUT, 'marks.txt'), marks.join('\n'));
  console.log(k, 'frames', marks);
} else if (mode === 'parts') {
  const info: Record<string, unknown> = {};
  for (const n of names) {
    const own = attackScene(n, PLAYER, { dpr: 2 });
    const old = attackScene(n, PLAYER, { dpr: 2, look: 'shared' });
    const caster = own.castStartMs !== null;
    const s = own.frame.scale * 2;
    const at = (p: { x: number; y: number }) => [Math.round(own.frame.left * 2 + p.x * s), Math.round((own.frame.top + OVERFLOW_TOP) * 2 + p.y * s)];
    const fly = own.hitMs + 96 + (own.impactMs - own.hitMs - 96) * 0.6;
    // the three enlarged pictures: figure, missile, impact / trail at contact, hit, a moment later
    const times = caster ? [own.hitMs - 40, fly, own.impactMs + 110] : [own.hitMs - 2, own.hitMs + 50, own.hitMs + 150];
    times.forEach((t, i) => save(`${n}-${i}.png`, own.render(t)));
    save(`${n}-old.png`, old.render(times[caster ? 0 : 1]));
    save(`${n}-real.png`, attackScene(n, PLAYER, { dpr: 1 }).render(times[caster ? 0 : 1]));
    const idle = own.enemy.actions.idle;
    const sprite = blank(idle.cell[0], idle.cell[1], [24, 30, 48]);
    paste(sprite, atlas(idle.url), 0, 0, idle.cell[0], idle.cell[1], 0, 0, 1);
    save(`${n}-sprite.png`, sprite);
    const orb = caster ? (own.fx[0] as SpellCast).stateAt(fly).orb! : own.emitter;
    info[n] = { caster, centres: caster ? [at(own.emitter), at(orb), at(own.target)] : [at(own.emitter), at(own.emitter), at(own.emitter)], times };
  }
  fs.writeFileSync(path.join(OUT, 'parts.json'), JSON.stringify(info, null, 1));
} else {
  console.error('strip | frames | parts');
  process.exit(1);
}
