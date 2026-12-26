// An enemy's defeat on the stage, without a browser: the effect is the game's own (pixel/defeat.ts), the stage is stage_sim.ts. An enemy
// that is not in the game yet is read from a folder with a manifest.json and put into the tables here only, in memory.
//   npx vite-node preview/defeat_sheet.ts -- strip <outDir> enemy=ogre [standin=<dir>] [player=archer] [stage=335]
//     [next=goblin_archer] [action=idle] [frame=0] [times=0,20,…] [cols=5] [at=max|contact] [w=670]
//   npx vite-node preview/defeat_sheet.ts -- frames <outDir> enemy=… name=… [slow=1] …       60 a second, from 400 ms before
//   npx vite-node preview/defeat_sheet.ts -- check <outDir> enemy=… …                       in numbers: eight seeds, every ms
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './disk';
import { encodePng } from './png.mjs';
import { OVERFLOW_TOP, STAGE_H, atlas, background, blank, crop, drawAction, drawBuffer, paste, type Rgba } from './stage_sim';
import { ADVENTURE_CONFIG } from '../src/config';
import { ENEMY_DEFS, type EnemyType } from '../src/enemyDefs';
import { planWalk, walkerContactWithin, walkerFootMaxX, walkStridePx } from '../src/walk';
import { DEFEAT_BODY_MS, ENEMY_DEFEAT } from '../src/pixel/defeat';
import { cellFromRgba, spriteBody } from '../src/pixel/fx/body';
import { RAMPS } from '../src/pixel/fx/color';
import { DEFEAT_MS, type DefeatParams } from '../src/pixel/fx/effects/defeatCommon';
import { alignedLayerOrigin } from '../src/pixel/fx/geometry';
import { PixelBuffer } from '../src/pixel/fx/index';
import type { FxEffect } from '../src/pixel/fx/types';
import { PIXEL_GROUND_PX, actionBox, enemyFootMaxX, enemyScaleOf, pixelBody, playerFootX, playerScaleFor } from '../src/pixel/layout';
import { buildPixelCharacter, type PixelCharacter, type RawPixelManifest } from '../src/pixel/manifest';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

// the rows of an enemy that is not in the game yet: any *_tables.ts next to this file (work copies only, never committed)
import.meta.glob('./*_tables.ts', { eager: true });

const args = process.argv.slice(2).filter((a) => a !== '--');
const [mode, outArg] = args.filter((a) => !a.includes('='));
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const OUT = path.resolve(outArg ?? '.');
fs.mkdirSync(OUT, { recursive: true });
const save = (name: string, im: Rgba) => fs.writeFileSync(path.join(OUT, name), encodePng(im.width, im.height, im.data));

const slug = (opt.enemy ?? 'ogre') as EnemyType;
if (opt.standin) {
  const dir = path.resolve(opt.standin);
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as RawPixelManifest;
  PIXEL_ENEMIES[slug] = buildPixelCharacter(raw, (f) => path.relative(REPO, path.join(dir, f)));
}
// every kind of defeat there is: the effect has the name of its file
const FILES = import.meta.glob<Record<string, FxEffect<DefeatParams>>>('../src/pixel/fx/effects/*.ts', { eager: true });
const EFFECTS = Object.fromEntries(Object.entries(FILES).map(([f, m]) => [path.basename(f, '.ts'), m[path.basename(f, '.ts')]]));
const FOOT_Y = STAGE_H - PIXEL_GROUND_PX;
const stageW = Number(opt.stage ?? 335);
const player = PIXEL_PLAYERS[opt.player ?? 'archer'];
const enemy = PIXEL_ENEMIES[slug];
const spec = ENEMY_DEFEAT[slug]!;

/** where it stands when it is struck down: at the edge it came from, or in front of the player */
function footX(c: PixelCharacter, type: EnemyType, at: string): number {
  const s = enemyScaleOf(c);
  const k = playerScaleFor(type);
  const body = pixelBody(player, k, playerFootX(stageW, ADVENTURE_CONFIG.PLAYER_X, player.actions.idle, k, false), FOOT_Y, false);
  const max = Math.min(Math.round(ENEMY_DEFS[type].spawnX * stageW), walkerFootMaxX(c, s, enemyFootMaxX(c, s, stageW), body.centerX));
  if (at !== 'contact' || !c.melee) return max;
  const step = walkStridePx(c, s) / 2;
  const contact = walkerContactWithin(body.centerX, c.melee.reach, s, max, step);
  return c.walk && c.actions.move && planWalk(max - contact, 1000, c.actions.move, step * 2).steps.length === 0 ? max : Math.round(contact);
}

function scene(seed: number) {
  const scale = enemyScaleOf(enemy);
  const action = enemy.actions[(opt.action ?? 'idle') as 'idle'] ?? enemy.actions.idle;
  const frame = Number(opt.frame ?? 0);
  const box = actionBox(action, scale, footX(enemy, slug, opt.at ?? 'contact'), FOOT_Y, false);
  // the same steps as startDefeat
  const origin = alignedLayerOrigin(box.left, box.top, scale, Math.min(0, box.left), Math.min(0, box.top));
  const [cw, ch] = action.cell;
  const sheet = atlas(action.url);
  const rgba = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((Math.floor(frame / action.columns) * ch + y) * sheet.width + (frame % action.columns) * cw) * 4;
    rgba.set(sheet.data.subarray(from, from + cw * 4), y * cw * 4);
  }
  const at = { x: Math.round((box.left - origin.left) / scale), y: Math.round((box.top - origin.top) / scale) };
  const bounds = {
    x0: Math.ceil((0 - origin.left) / scale),
    y0: Math.ceil((0 - origin.top) / scale),
    x1: Math.floor((stageW - origin.left) / scale),
    y1: Math.floor((STAGE_H - origin.top) / scale),
  };
  const params: DefeatParams = { body: spriteBody(cellFromRgba(rgba, cw, ch, false), at)!, dir: 1, bodyMs: DEFEAT_BODY_MS, bounds, ramp: RAMPS[spec.ramp], sparse: spec.sparse, seed };
  const buf = new PixelBuffer(Math.max(bounds.x1, at.x + cw), Math.max(bounds.y1, at.y + ch));
  const effect = EFFECTS[spec.kind];
  const nextType = (opt.next ?? 'goblin_archer') as EnemyType;
  const next = PIXEL_ENEMIES[nextType];
  /** ms since the last hit */
  const layer = (t: number) => {
    buf.clear();
    if (t >= 0) effect.draw(buf, t, params);
    return buf;
  };
  const render = (t: number, dpr = 2): Rgba => {
    const bg = background(stageW, dpr);
    const out: Rgba = { ...bg, data: bg.data.slice() };
    const came = t >= ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS;
    const k = playerScaleFor(came ? nextType : slug);
    const idle = player.actions.idle;
    drawAction(out, idle, 0, actionBox(idle, k, playerFootX(stageW, ADVENTURE_CONFIG.PLAYER_X, idle, k, false), FOOT_Y, false), dpr, false);
    if (t < 0) drawAction(out, action, frame, box, dpr, false);
    drawBuffer(out, layer(t), origin.left * dpr, (origin.top + OVERFLOW_TOP) * dpr, scale * dpr);
    if (came) {
      const a = next.actions.idle;
      drawAction(out, a, 0, actionBox(a, enemyScaleOf(next), footX(next, nextType, 'max'), FOOT_Y, false), dpr, false);
    }
    return out;
  };
  return { render, layer, params };
}

if (mode === 'strip') {
  const times = (opt.times ?? '0,20,40,60,90,120,150,180,210,240,270,300,360,440,540,640').split(',').map(Number);
  const cols = Number(opt.cols ?? 4);
  const s = scene(Number(opt.seed ?? 7));
  const [w, h] = [Number(opt.w ?? stageW * 2), (STAGE_H + OVERFLOW_TOP) * 2];
  const x0 = stageW * 2 - w;
  const sheet = blank(cols * (w + 6), Math.ceil(times.length / cols) * (h + 6), [255, 255, 255]);
  times.forEach((t, i) => paste(sheet, crop(s.render(t), x0, 0, w, h), 0, 0, w, h, (i % cols) * (w + 6), Math.floor(i / cols) * (h + 6), 1));
  save(opt.file ?? `defeat-${slug}-${opt.player ?? 'archer'}-${stageW}.png`, sheet);
  console.log(sheet.width, sheet.height, times.join(' '));
} else if (mode === 'frames') {
  const s = scene(Number(opt.seed ?? 7));
  const slow = Number(opt.slow ?? 1);
  let k = 0;
  for (let t = -400 / slow; t <= DEFEAT_MS + 150 / slow; t += 1000 / 60 / slow) save(`${opt.name}-${String(k++).padStart(4, '0')}.png`, s.render(t));
  fs.writeFileSync(path.join(OUT, `${opt.name}.json`), JSON.stringify({ frames: k, stageW, slow }));
  console.log(opt.name, k);
} else if (mode === 'check') {
  for (let seed = 1; seed <= 8; seed++) {
    const { layer, params } = scene(seed);
    const own = new Set(params.body.pixels.map((b) => b.c));
    for (const ramp of Object.values(RAMPS)) for (const c of ramp) own.delete(c); // an effect may use more than its own ramp
    if (seed === 1) console.log(`own colours that are also in a ramp: ${new Set(params.body.pixels.map((b) => b.c)).size - own.size}; pixels drawn at 0 / 200 / 280 / 300 / 340 / 380 ms: ${[0, 200, 280, 300, 340, 380].map((t) => layer(t).countDrawn()).join(' / ')}`);
    const count = (t: number) => layer(t).data.reduce((n, c) => n + (c && own.has(c) ? 1 : 0), 0);
    let gone = 0;
    let late = 0;
    let ms = 0;
    for (let t = 0; t < DEFEAT_MS; t++) {
      const before = performance.now();
      layer(t);
      ms = Math.max(ms, t > 20 ? performance.now() - before : 0);
      if (count(t) > 0) gone = t + 1;
      if (t >= ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS) late = Math.max(late, params.body.bottom - (layer(t).bounds()?.y0 ?? params.body.bottom) + 1);
    }
    console.log(`seed ${seed}: ${layer(ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS).countDrawn()} px when the next one comes; the body is gone at ${gone} ms (limit ${DEFEAT_BODY_MS}); what is left when the next one comes is ${late} rows high; at ${DEFEAT_MS - 100} ms ${layer(DEFEAT_MS - 100).countDrawn()} px; slowest frame ${ms.toFixed(1)} ms`);
  }
} else throw new Error('mode: strip | frames | check');
