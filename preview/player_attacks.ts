// Pictures of a player's own spell (playerAttackFx.ts), without a browser: the same stage as stage_sim.ts, the other way round.
//   npx vite-node preview/player_attacks.ts -- strip <outDir> [player=bard] [enemy=shaman] [scale=2] [look=shared] [step=16]
//        stage=307 = the 360 px wide phone; standin=<dir> = a player whose drawings are not imported yet
//   npx vite-node preview/player_attacks.ts -- parts <outDir> [players=bard,necromancer] [enemies=shaman]    the pieces for player_sheets.py; without players= everybody who casts or strikes
//   npx vite-node preview/player_attacks.ts -- frames <outDir> [player=bard] [enemy=…] [look=shared] [name=frames]   240 a second, raw RGBA, about 450 MB an attack: every fourth picture is real speed at 60, all of them a quarter of it
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from './png.mjs';
import { playerScene } from './player_scene';
import { fail, readArgs, readStandins } from './previews'; // also reads the *_tables.ts
import { blank, crop, paste, type Rgba } from './stage_sim';
import { PIXEL_SCALE } from '../src/pixel/layout';
import { PIXEL_PLAYERS } from '../src/pixel/registry';

const { mode, out: OUT, opt } = readArgs({
  strip: 'player enemy scale look step stage standin',
  parts: 'players enemies standin',
  frames: 'player enemy scale look stage lengthMs name standin',
});
readStandins(opt.standin); // a player whose drawings are not imported yet
for (const p of (opt.players ?? opt.player ?? '').split(',')) if (p && !PIXEL_PLAYERS[p]?.cast && !PIXEL_PLAYERS[p]?.melee) fail(`no player ${p} who casts or strikes`);
fs.mkdirSync(OUT, { recursive: true });
const save = (file: string, p: Rgba) => fs.writeFileSync(path.join(OUT, file), encodePng(p.width, p.height, p.data));
const who = opt.player ?? 'bard';
const look = opt.look === 'shared' ? 'shared' : 'own';
const scale = Number(opt.scale ?? PIXEL_SCALE);
if (mode === 'strip') {
  const a = playerScene(who, opt.enemy ?? 'shaman', { look, scale, stageW: Number(opt.stage ?? 335) });
  const step = Number(opt.step ?? 16);
  const cut = (from: number, to: number, c: { x: number; y: number }, w: number, h: number, cols: number, file: string) => {
    const times: number[] = [];
    for (let t = from; t <= to; t += step) times.push(t);
    const sheet = blank(cols * (w + 6), Math.ceil(times.length / cols) * (h + 6), [255, 255, 255]);
    times.forEach((t, i) => paste(sheet, crop(a.render(t), c.x - w / 2, c.y - h / 2, w, h), 0, 0, w, h, (i % cols) * (w + 6), Math.floor(i / cols) * (h + 6), 1));
    save(file, sheet);
    console.log(file, sheet.width, sheet.height, `${times.length} pictures ${Math.round(from)}..${Math.round(to)}`);
  };
  const s = a.k;
  if (a.melee) cut(a.castStartMs - 16, a.endMs - 60, a.px(a.target), 100 * s, 90 * s, 5, `${who}-1-cut.png`);
  else {
    cut(a.castStartMs, a.hitMs + a.releaseMs, a.px(a.from), 60 * s, 52 * s, 8, `${who}-1-charge.png`);
    const mid = { x: (a.px(a.from).x + a.px(a.target).x) / 2, y: a.px(a.from).y + 10 * s };
    cut(a.hitMs + a.releaseMs, a.impactMs + 16, mid, 130 * s, 50 * s, 4, `${who}-2-flight.png`);
    cut(a.impactMs, a.endMs, a.px(a.target), 60 * s, 66 * s, 8, `${who}-3-impact.png`);
    const left = a.kickedLeft();
    if (left !== null) console.log(`kick: at its furthest the drawing begins ${left} px from the edge of the stage${left < 0 ? ' (CUT OFF: the drawing that fires must reach less far back than the stance)' : ''}`);
  }
}
if (mode === 'parts') {
  // per player: three moments of the charge (or of the cut), the missile, two of the impact; enlarged and at game size
  const enemies = (opt.enemies ?? 'shaman,death_knight').split(',');
  for (const p of opt.players?.split(',') ?? Object.keys(PIXEL_PLAYERS).filter((p) => PIXEL_PLAYERS[p].cast || PIXEL_PLAYERS[p].melee)) {
    for (const enemy of enemies) for (const l of ['own', 'shared'] as const) for (const k of [PIXEL_SCALE, 1.5]) {
      const name = `${p}-${enemy}-${l}-${k}`;
      const a = playerScene(p, enemy, { look: l, scale: k, dpr: 6 / k });
      const small = playerScene(p, enemy, { look: l, scale: k });
      const leaves = a.hitMs + a.releaseMs;
      const fly = leaves + (a.impactMs - leaves) * 0.62;
      const times = a.melee
        ? [a.castStartMs - 60, a.castStartMs + 25, a.impactMs + 5, a.impactMs + 60, a.impactMs + 130, a.impactMs + 220]
        : [a.castStartMs + 90, a.castStartMs + 190, a.hitMs - 60, fly, a.impactMs + 60, a.impactMs + 170];
      const [f, g] = [a.px(a.from), a.px(a.target)];
      times.forEach((t, i) => {
        const c = a.melee ? { x: g.x - 100, y: g.y } : i < 3 ? { x: f.x - 30, y: f.y } : i === 3 ? { x: f.x + (g.x - f.x) * 0.5, y: f.y + 24 } : g;
        save(`${name}-big${i}.png`, crop(a.render(t), Math.round(c.x - 180), Math.round(c.y - 185), 360, 370));
        save(`${name}-game${i}.png`, small.render(t));
      });
    }
  }
}
if (mode === 'frames') {
  // four pictures per 60th of a second: every fourth is real speed, all of them quarter speed
  const a = playerScene(who, opt.enemy ?? 'shaman', { look, scale, stageW: Number(opt.stage ?? 335) });
  const n = Math.ceil((Number(opt.lengthMs ?? a.endMs + 500) * 240) / 1000);
  const fd = fs.openSync(path.join(OUT, `${opt.name ?? 'frames'}.rgba`), 'w');
  let size = [0, 0];
  for (let i = 0; i < n; i++) {
    const p = a.render((i * 1000) / 240);
    size = [p.width, p.height];
    fs.writeSync(fd, p.data);
  }
  fs.closeSync(fd);
  console.log(opt.name, n, size.join('x'), 'endMs', Math.round(a.endMs));
}
