// A player's own attack before it is in the game (or after), without a browser: preview_fx.ts the other way round. Each mode takes less than a minute.
//   npx vite-node preview/preview_player.ts -- <mode> <outDir> …
//   shapes  who=ninja_a,ninja_b [with=archer,spellblade] [t=45,320]   looks side by side: enlarged, at game size, at game size in one grey; and how much each of
//           `who` shares with everybody (the numbers of playerAttackFx.test.ts; ends with an error at its limit)
//           t = ms from the hit at which a melee blow is looked at (45 without it): for a blow whose main shape comes later. Those who are over by then do not count
//           a melee enemy's looks too: who= and with= take any row of the tables, ENEMY_ATTACK_FX included
//   moments player=ninja [enemy=goblin,zombie | all] [at=c10,h-20,h50,f50,i40] [stage=307] [cols=4] [grey=1]   the moments asked for, whole stage at game size:
//           c = ms from cast_start, h = from the hit event, i = from the impact, f = per cent of the flight. An error when nothing is drawn at one of them
//   face    player=ninja [face=x0,y0,x1,y1]   how much of the player's OWN face the effect covers in the charge, the release and the flight: every
//           enemy, at the size the game has the player there (2 and 1.5), on both phones. The face is looked for in every drawing (the box is in the
//           picture: look at it); face= is needed for a player who is not in FACES (cells of the idle drawing). An error from a quarter on
//           two numbers for somebody who strikes: the effect, and the enemy's BODY, which the game draws in front of the player unless the row says inFront
//           (0 % then; what it would be without is said as well). The pictures of this tool always have the player in front
//   free    player=ninja [from=28,58]   before a shape is drawn: how many cells in front of a point no enemy reaches, height by height, on both phones; and
//           a picture of all enemies at once in the player's cells. from = cells in front of the feet anchor, cells above the ground (none: where the
//           effect begins in the manifest). Enemies stand still here (idle drawings); one that is attacking reaches further
// Passed but without sprites yet (src/pixel/fx/preview/waitingPlayers.ts): only standin=<dir>[,<dir>]. Not passed yet: the row (or several, under names of your own)
// in a *_tables.ts next to this file, drawings with standin= as well.
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from './png.mjs';
import { playerScene } from './player_scene';
import { FACES, fail, headMoves, label, readArgs, readStandins, type FaceBox } from './previews';
import { atlas, blank, crop, paste, type Rgba } from './stage_sim';
import type { EnemyType } from '../src/enemyDefs';
import { slashGeometry } from '../src/pixel/attackStyle';
import { ENEMY_ATTACK_FX, type EnemyAttackFx } from '../src/pixel/enemyAttackFx';
import { PixelBuffer, RAMPS, RELEASE_MS, SLASH_CONTACT_MS, SpellCast, fxInstance, unpack } from '../src/pixel/fx/index';
import { playerScaleFor } from '../src/pixel/layout';
import { WAITING_PLAYER_FX } from '../src/pixel/fx/preview/waitingPlayers';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

const { mode, out: OUT, opt } = readArgs({ shapes: 'who with t', moments: 'player enemy at stage cols grey standin', face: 'player face standin', free: 'player from standin' });
readStandins(opt.standin);
fs.mkdirSync(OUT, { recursive: true });
const save = (file: string, p: Rgba) => {
  fs.writeFileSync(path.join(OUT, file), encodePng(p.width, p.height, p.data));
  console.log(path.join(OUT, file), `${p.width}x${p.height}`);
};
const GROUND = [31, 41, 51] as const;
const GREY = [205, 205, 205, 255] as const;
const PHONES = [335, 307]; // the stage on a 390 and on a 360 px wide phone

if (mode === 'shapes') {
  const TABLE = { ...ENEMY_ATTACK_FX, ...WAITING_PLAYER_FX, ...PLAYER_ATTACK_FX } as Record<string, EnemyAttackFx>;
  const mine = opt.who?.split(',') ?? fail('who= ? (rows of the tables)');
  const show = [...mine, ...(opt.with?.split(',') ?? [])];
  for (const s of show) if (!TABLE[s]) fail(`no effect called ${s} (the archer's arrow is not in the tables)`);
  // the same places and times as "they differ in shape" in playerAttackFx.test.ts
  const [W, H, HAND, CHEST] = [190, 130, { x: 50, y: 50 }, { x: 138, y: 66 }];
  const blows = Object.fromEntries((opt.t?.split(',') ?? []).map((v) => [`blow h${v}`, /^\d+$/.test(v) ? SLASH_CONTACT_MS + Number(v) : fail(`t=${v}: whole ms from the hit`)]));
  const MOMENTS: Record<EnemyAttackFx['kind'], Record<string, number>> = { cast: { figure: 280, missile: 566, impact: 821 }, melee: { cut: 105, ...(opt.t ? blows : { blow: 105 }) } };
  const draw = (fx: EnemyAttackFx, moment: string, t: number): PixelBuffer => {
    const b = new PixelBuffer(W, H);
    if (fx.kind === 'cast') {
      const cast = new SpellCast({ startMs: 0, windowMs: 380, emitter: HAND, ramp: RAMPS[fx.ramp], look: fx.look, dir: 1, radius: 20, seed: 9 });
      cast.release(380, { target: CHEST, flightMs: 255 });
      cast.draw(b, t < 380 ? t : t + cast.releaseMs - RELEASE_MS); // a gun's shot leaves sooner: the same moments of its flight and impact
    } else if (moment === 'cut') {
      const g = slashGeometry(CHEST, 49.5, 1);
      fxInstance(fx.cut, { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, width: 10, seed: 7, hit: CHEST, ramp: RAMPS[fx.cutRamp] }, 0).draw(b, (fx as { cutLeadMs?: number }).cutLeadMs ? 15 : t); // several strikes: the first of them
    } else fxInstance(fx.blow, { at: CHEST, angle: 0.55, forward: 1, groundY: 118, seed: 7, ramp: RAMPS[fx.blowRamp] }, SLASH_CONTACT_MS).draw(b, t);
    return b;
  };
  const drawn = (b: PixelBuffer) => new Set([...b.data.keys()].filter((i) => b.data[i]));
  const LIMIT = 0.62;
  let over = 0;
  const [CW, CH, BIG, GAME] = [72, 64, 4, 2];
  const rows = [...new Set(show.map((s) => TABLE[s].kind))].flatMap((kind) => Object.entries(MOMENTS[kind]).map(([m, t]) => ({ kind, m, t })));
  const rowH = 16 + CH * (BIG + GAME) + 6;
  const sheet = blank(show.length * (CW * BIG + 6), rows.length * rowH, [16, 17, 24]);
  rows.forEach(({ kind, m, t }, r) => {
    const all = Object.keys(TABLE).filter((s) => TABLE[s].kind === kind).map((s) => ({ s, px: drawn(draw(TABLE[s], m, t)) }));
    show.forEach((s, c) => {
      const [X, Y] = [c * (CW * BIG + 6), r * rowH];
      if (TABLE[s].kind !== kind) return;
      label(sheet, `${s} ${m}`, X + 2, Y + 3);
      const b = draw(TABLE[s], m, t);
      const at = [...drawn(b)];
      if (!at.length) return; // over by then
      const mid = (v: number[]) => Math.round((Math.min(...v) + Math.max(...v)) / 2);
      const [xs, ys] = [at.map((i) => i % W), at.map((i) => Math.floor(i / W))];
      // what a gun leaves at its muzzle is far from what it hits: then the picture is of the place that is hit
      const wide = m === 'impact' && Math.max(...xs) - Math.min(...xs) >= CW;
      const [x0, y0] = [(wide ? CHEST.x : mid(xs)) - CW / 2, (wide ? CHEST.y - 8 : mid(ys)) - CH / 2];
      const part = (grey: boolean): Rgba => {
        const p = blank(CW, CH, GROUND);
        for (const i of at) {
          const [x, y] = [(i % W) - x0, Math.floor(i / W) - y0];
          if (x >= 0 && y >= 0 && x < CW && y < CH) p.data.set(grey ? GREY : unpack(b.data[i]), (y * CW + x) * 4);
        }
        return p;
      };
      const [own, grey] = [part(false), part(true)];
      paste(sheet, own, 0, 0, CW, CH, X, Y + 16, BIG);
      paste(sheet, own, 0, 0, CW, CH, X, Y + 16 + CH * BIG, GAME);
      paste(sheet, grey, 0, 0, CW, CH, X + CW * GAME, Y + 16 + CH * BIG, GAME);
    });
    for (const s of mine.filter((n) => TABLE[n].kind === kind)) {
      const me = all.find((a) => a.s === s)!.px;
      if (!me.size) {
        if (m in blows) fail(`${s} ${m}: nothing is drawn then`);
        console.log(`${s.padEnd(14)} ${m.padEnd(8)} is over by then`);
        continue;
      }
      const near = all.filter((a) => a.s !== s).map((a) => {
        const both = [...me].filter((i) => a.px.has(i)).length;
        return { s: a.s, same: both / Math.max(1, me.size + a.px.size - both) };
      }).sort((a, b) => b.same - a.same);
      const bad = near.filter((n) => n.same >= LIMIT);
      over += bad.length;
      console.log(`${s.padEnd(14)} ${m.padEnd(8)} shares ${near.slice(0, 4).map((n) => `${n.s} ${Math.round(n.same * 100)} %`).join(', ')}${bad.length ? `   TOO ALIKE: ${bad.map((n) => n.s).join(', ')} (limit ${LIMIT * 100} %)` : ''}`);
    }
  });
  save(`${mine.join('-')}-shapes.png`, sheet);
  if (over) fail(`${over} times at or over the limit of ${LIMIT * 100} %`);
}

const who = opt.player ?? '';
if (mode !== 'shapes' && !PIXEL_PLAYERS[who]?.cast && !PIXEL_PLAYERS[who]?.melee) fail(`player=${who}: no such player who casts or strikes${opt.standin ? '' : ' (standin=<dir> ?)'}`);

if (mode === 'moments') {
  const stageW = Number(opt.stage ?? 335);
  const cols = Number(opt.cols ?? 4);
  const [h, top, head] = [190, 35, 16];
  const bare: string[] = [];
  for (const enemy of opt.enemy === 'all' ? Object.keys(PIXEL_ENEMIES) : (opt.enemy ?? 'goblin').split(',')) {
    if (!PIXEL_ENEMIES[enemy]) fail(`no enemy ${enemy}`);
    const a = playerScene(who, enemy, { stageW, dpr: 1, scale: playerScaleFor(enemy as EnemyType) });
    const asked = (opt.at ?? (a.melee ? 'h-60,h-30,h5,h40,h100,h180' : 'c10,c90,c190,h-20,h15,h60,f30,f70,i10,i60,i150,i300')).split(',');
    const sheet = blank(cols * (stageW + 4), Math.ceil(asked.length / cols) * (h + head), [16, 17, 24]);
    asked.forEach((tag, i) => {
      const n = Number(tag.slice(1));
      const from: Record<string, number> = { c: a.castStartMs, h: a.hitMs, i: a.impactMs, f: a.hitMs + a.releaseMs };
      if (!(tag[0] in from) || tag.length < 2 || Number.isNaN(n)) fail(`at=${tag}: c10, h-20, f50 or i40`);
      const t = from[tag[0]] + (tag[0] === 'f' ? (n / 100) * (a.impactMs - from.f) : n);
      if (!a.layer(t).countDrawn()) bare.push(`${enemy} ${tag}`);
      let p = a.render(t);
      if (opt.grey) {
        const none = a.render(t, false, false);
        const fx = a.render(t, false);
        p = { ...fx, data: fx.data.slice() };
        for (let k = 0; k < p.data.length; k += 4) p.data.set([0, 1, 2].some((c) => fx.data[k + c] !== none.data[k + c]) ? GREY : [...GROUND, 255], k);
      }
      const [X, Y] = [(i % cols) * (stageW + 4), Math.floor(i / cols) * (h + head)];
      label(sheet, `${enemy} ${tag}`, X + 2, Y + 3);
      paste(sheet, crop(p, 0, top, stageW, h), 0, 0, stageW, h, X, Y + head, 1);
    });
    console.log(`${who} / ${enemy}: cast_start ${a.castStartMs}, hit ${a.hitMs}, impact ${Math.round(a.impactMs)}, end ${Math.round(a.endMs)}`);
    save(`${who}-${enemy}-${stageW}${opt.grey ? '-grey' : ''}.png`, sheet);
  }
  if (bare.length) fail(`nothing is drawn at: ${bare.join(', ')}`);
}

if (mode === 'face') {
  const box = (opt.face?.split(',').map(Number) as unknown as FaceBox | undefined) ?? FACES[who] ?? fail(`${who} is not in FACES (previews.ts): face=x0,y0,x1,y1, cells of the idle drawing`);
  if (box.length !== 4 || box.some(Number.isNaN)) fail('face=x0,y0,x1,y1');
  const { idle, attack } = PIXEL_PLAYERS[who].actions;
  const moves = headMoves(idle, attack, box, true);
  console.log(`${who}: face in the drawings of the attack, moved by (cells; share of the head that looks different): ${moves.map((m) => `${m.dx},${m.dy} (${Math.round(m.off * 100)} %)`).join('  ')}`);
  // the players in the game: 20 % at most, and the box is right. Old drawings as stand-ins: about half, and it was one cell off, which is 12 to 14 points for an arrow under the chin
  if (moves.some((m) => m.off > 0.3)) console.log('  look: these drawings differ a lot from the idle one, the box may be a cell off; near the limit measure again with the real drawings');
  type Scene = ReturnType<typeof playerScene>;
  /** the cells of the face on the stage, CSS px of their middles */
  const faceAt = (a: Scene, t: number, scale: number) => {
    const { act, frame, box: b } = a.drawing(t);
    const m = act === attack ? moves[frame] : { dx: 0, dy: 0 };
    const [ox, oy] = [Math.round(act.anchor[0] - idle.anchor[0]) + m.dx, Math.round(act.anchor[1] - idle.anchor[1]) + m.dy];
    const cells: { x: number; y: number }[] = [];
    for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) cells.push({ x: b.left + (x + ox + 0.5) * scale, y: b.top + (y + oy + 0.5) * scale });
    return cells;
  };
  const LIMIT = 0.25;
  type Worst = { share: number; enemy: string; stageW: number; scale: number; t: number };
  const worst = new Map<string, Worst>();
  const bodies = new Map<string, Worst>();
  const row = PLAYER_ATTACK_FX[who as keyof typeof PLAYER_ATTACK_FX];
  const atOnce = row?.kind === 'cast' && row.look.shot?.releaseMs === 0; // a gun without a release
  const phases = PIXEL_PLAYERS[who].melee ? ['cut', 'blow'] : ['charge', ...(atOnce ? [] : ['release']), 'flight'];
  for (const enemy of Object.keys(PIXEL_ENEMIES)) for (const stageW of PHONES) {
    const scale = playerScaleFor(enemy as EnemyType);
    const a = playerScene(who, enemy, { stageW, dpr: 1, scale });
    for (let t = a.castStartMs; t < (a.melee ? a.overMs : a.impactMs); t += 4) {
      const phase = a.melee ? phases[t < a.hitMs ? 0 : 1] : t < a.hitMs ? 'charge' : t < a.hitMs + a.releaseMs ? 'release' : 'flight';
      const b = a.layer(t);
      const cells = faceAt(a, t, scale);
      const share = cells.filter((c) => {
        const [x, y] = [Math.floor((c.x - a.frame.left) / scale), Math.floor((c.y - a.frame.top) / scale)];
        return x >= 0 && y >= 0 && x < b.width && y < b.height && b.data[y * b.width + x];
      }).length / cells.length;
      const key = `${scale} ${stageW} ${phase}`;
      if (!worst.has(key) || share > worst.get(key)!.share) worst.set(key, { share, enemy, stageW, scale, t });
      if (!a.melee || t >= a.endMs) continue; // whoever stays at home is never behind an enemy
      const e = a.foe(t);
      const [[w, h], sheet, es] = [e.act.cell, atlas(e.act.url), a.feet.enemyScale];
      const under = cells.filter((c) => {
        const [x, y] = [Math.floor((c.x - e.box.left) / es), Math.floor((c.y - e.box.top) / es)];
        return x >= 0 && y >= 0 && x < w && y < h && sheet.data[((Math.floor(e.frame / e.act.columns) * h + y) * sheet.width + (e.frame % e.act.columns) * w + x) * 4 + 3];
      }).length / cells.length;
      const line = `${scale} ${stageW}`;
      if (!bodies.has(line) || under > bodies.get(line)!.share) bodies.set(line, { share: under, enemy, stageW, scale, t });
    }
  }
  const scales = [...new Set([...worst.values()].map((w) => w.scale))].sort((a, b) => b - a);
  const lines = scales.flatMap((scale) => PHONES.map((stageW) => ({ scale, stageW })));
  const [vw, vh, Z, head] = [130, 130, 3, 16];
  const sheet = blank(phases.length * (vw * Z + 4), lines.length * (vh * Z + head), [16, 17, 24]);
  const inFront = row?.kind === 'melee' && !!row.inFront;
  const pct = (n: number) => `${Math.round(n * 100)} %`;
  lines.forEach(({ scale, stageW }, r) => {
    const body = bodies.get(`${scale} ${stageW}`);
    const bodySays = !body ? '' : inFront ? `; enemy's body 0 % (inFront; without it ${pct(body.share)}, ${body.enemy})` : `; enemy's body ${pct(body.share)}${body.share >= LIMIT ? ` TOO MUCH (${body.enemy}): inFront is missing in the row` : ''}`;
    console.log(`x${scale} phone ${stageW === 335 ? 390 : 360}: ${body ? 'effect ' : ''}${phases.map((p) => {
      const w = worst.get(`${scale} ${stageW} ${p}`)!;
      return `${p} ${Math.round(w.share * 100)} %${w.share >= LIMIT ? ` TOO MUCH (${w.enemy}, ${Math.round(w.t - playerScene(who, w.enemy, { stageW, dpr: 1, scale }).hitMs)} ms from the hit)` : ''}`;
    }).join(', ')}${bodySays}`);
    phases.forEach((p, c) => {
      const w = worst.get(`${scale} ${stageW} ${p}`)!;
      const a = playerScene(who, w.enemy, { stageW, dpr: 1, scale });
      const pic = a.render(w.t);
      const cells = faceAt(a, w.t, scale);
      const [l, u, e, d] = [cells[0].x - scale / 2, cells[0].y - scale / 2, cells[cells.length - 1].x + scale / 2, cells[cells.length - 1].y + scale / 2].map(Math.round);
      const up = 40; // the pictures begin this far above the stage
      for (let x = l - 1; x <= e; x++) for (const y of [u - 1, d]) pic.data.set([255, 60, 200, 255], ((y + up) * pic.width + x) * 4);
      for (let y = u - 1; y <= d; y++) for (const x of [l - 1, e]) pic.data.set([255, 60, 200, 255], ((y + up) * pic.width + x) * 4);
      const [X, Y] = [c * (vw * Z + 4), r * (vh * Z + head)];
      label(sheet, `${p} ${Math.round(w.share * 100)}% x${scale} ${stageW} ${w.enemy}`, X + 2, Y + 3);
      paste(sheet, crop(pic, Math.max(0, l - 40), Math.max(0, u + up - 30), vw, vh), 0, 0, vw, vh, X, Y + head, Z);
    });
  });
  save(`${who}-face.png`, sheet);
  const all = [...worst.values(), ...(inFront ? [] : bodies.values())];
  const bad = all.filter((w) => w.share >= LIMIT).length;
  if (bad) fail(`${who}'s own face: ${bad} of ${all.length} at a quarter or more`);
}

if (mode === 'free') {
  const { cast, melee, actions: { attack } } = PIXEL_PLAYERS[who];
  const pose = attack.events.find((e) => e.name === (cast ? 'cast_start' : 'hit'))!.frame;
  const [ex, ey] = cast ? cast.emitters[pose] : melee!.tip;
  const [ax, ay] = attack.anchor;
  const [ahead, high] = opt.from?.split(',').map(Number) ?? [Math.round(ex - ax), Math.round(ay - ey)];
  if (![ahead, high].every(Number.isInteger)) fail('from=28,58: cells in front of the feet anchor, cells above the ground');
  const [COLS, ROWS, BACK] = [150, 122, 45]; // the picture, in the player's cells; BACK = cells behind the anchor
  /** per height above the ground: the first cell in front of the anchor that an enemy reaches */
  const first = new Map<number, { cell: number; enemy: string; phone: number }>();
  const crowd = new Uint8Array(COLS * ROWS);
  for (const enemy of Object.keys(PIXEL_ENEMIES)) for (const stageW of PHONES) {
    const scale = playerScaleFor(enemy as EnemyType);
    const { feet } = playerScene(who, enemy, { stageW, dpr: 1, scale });
    const { idle } = PIXEL_ENEMIES[enemy].actions;
    const [[w, h], sheet, es] = [idle.cell, atlas(idle.url), feet.enemyScale];
    const here = new Set<number>();
    for (let f = 0; f < idle.frames; f++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!sheet.data[((Math.floor(f / idle.columns) * h + y) * sheet.width + (f % idle.columns) * w + x) * 4 + 3]) continue;
      // one cell of the enemy, in the player's cells from the player's anchor
      const [l, d] = [(feet.enemy + (x - idle.anchor[0]) * es - feet.player) / scale, ((idle.anchor[1] - y) * es) / scale];
      for (let up = Math.floor(d - es / scale) + 1; up <= Math.ceil(d); up++) for (let c = Math.floor(l); c < l + es / scale; c++) {
        if (up < 1) continue;
        if (c < (first.get(up)?.cell ?? Infinity)) first.set(up, { cell: c, enemy, phone: stageW === 335 ? 390 : 360 });
        if (up <= ROWS && c + BACK >= 0 && c + BACK < COLS) here.add((ROWS - up) * COLS + c + BACK);
      }
    }
    for (const i of here) crowd[i]++;
  }
  console.log(`${who}: from ${ahead} in front, ${high} high; the stage ends ${Math.floor(181 / 2)} high (${Math.floor(181 / 1.5)} against the enemies that make the player smaller)`);
  const rows = [...first].filter(([up, n]) => up <= 90 && n.cell > ahead - 20).sort((a, b) => b[0] - a[0]).map(([up, n]) => ({ up, free: n.cell - ahead - 1, what: `${n.enemy} ${n.phone}` }));
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (rows[j + 1]?.free === rows[i].free && rows[j + 1].what === rows[i].what) j++;
    const rel = (r: { up: number }) => `${r.up >= high ? '+' : ''}${r.up - high}`;
    console.log(`${(i === j ? rel(rows[i]) : `${rel(rows[i])} to ${rel(rows[j])}`).padEnd(12)} (${rows[i].up}${i === j ? '' : `-${rows[j].up}`} high)`.padEnd(30), `${rows[i].free < 0 ? 'none' : `${rows[i].free} cells`}`.padEnd(10), rows[i].what);
    i = j + 1;
  }
  const map = blank(COLS, ROWS, GROUND);
  const most = Math.max(...crowd);
  crowd.forEach((n, i) => n && map.data.set([90 + (130 * n) / most, 70, 60, 255], i * 4));
  paste(map, atlas(attack.url), (pose % attack.columns) * attack.cell[0], Math.floor(pose / attack.columns) * attack.cell[1], ...attack.cell, BACK - Math.floor(ax), ROWS - Math.round(ay), 1);
  const Z = 6;
  const big = blank(COLS * Z, ROWS * Z, GROUND);
  paste(big, map, 0, 0, COLS, ROWS, 0, 0, Z);
  const line = (x: number, y: number, len: number, across: boolean, rgb: readonly number[]) => {
    for (let k = 0; k < len; k++) big.data.set([...rgb, 255], ((y + (across ? 0 : k)) * big.width + x + (across ? k : 0)) * 4);
  };
  // a line every ten cells from the point; the point itself in white
  const [X, Y] = [(BACK + ahead) * Z, (ROWS - high) * Z];
  for (let k = -Math.floor(X / (10 * Z)); X + k * 10 * Z < big.width; k++) line(X + k * 10 * Z, 0, big.height, false, k ? [70, 84, 100] : [230, 230, 230]);
  for (let k = -Math.floor(Y / (10 * Z)); Y + k * 10 * Z < big.height; k++) line(0, Y + k * 10 * Z, big.width, true, k ? [70, 84, 100] : [230, 230, 230]);
  line(0, (ROWS - 90) * Z, big.width, true, [255, 200, 60]); // the top edge of the stage at 2
  save(`${who}-free.png`, big);
}
