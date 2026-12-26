// How many pixels of an attack are cut off by the stage or touch its edge at one moment, and how many lie on what is written above the stage:
// used by stage_edges.test.ts and stage_edges_enemy.test.ts. What is painted
// outside the stage counts as well (there it is not to be seen: it is what the stage has cut away). Two things are told apart: a shape, which
// must not be cut, and chips, loose little pieces, which may fly on over the edge.
import './previews'; // also reads the *_tables.ts
import { playerScene } from './player_scene';
import { OVERFLOW_TOP, STAGE_H, attackScene, waveOf } from './stage_sim';
import type { EnemyType } from '../src/enemyDefs';
import { SLASH_CONTACT_MS, type FxDrawable, type FxLayerFrame } from '../src/pixel/fx/index';
import { playerScaleFor } from '../src/pixel/layout';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { PIXEL_ENEMIES } from '../src/pixel/registry';

/** the stage on a 390 and on a 360 px wide phone, in the px the game computes in */
export const PHONES = [468, 432] as const;
/** the same two before the stage was laid out wider than the screen. The attacks were drawn for these and FREE_BEHIND is measured here; no screen
 *  has so narrow a stage any more (320 px: 384), so whoever keeps to that number has room everywhere */
export const TIGHT = [335, 307] as const;
/** what stands above the stage (x0, y0, x1, y1 in px of the stage, measured in the browser): hearts, health bar, the word TARGET, the number */
export const HUD: Record<number, Record<string, readonly [number, number, number, number]>> = {
  468: { hearts: [35.5, -21.6, 95.5, -4.8], bar: [360.5, -15.6, 444.5, -8.4], label: [177, -44, 252, -25], value: [267, -62.5, 291, -8.4] },
  432: { hearts: [30.5, -21.6, 90.5, -4.8], bar: [329.5, -15.6, 413.5, -8.4], label: [156, -44, 230, -25], value: [246, -62.5, 275, -8.4] },
  335: { hearts: [22, -18, 72, -4], bar: [253, -13, 323, -7], label: [120, -37, 182, -21], value: [195, -52, 215, -7] },
  307: { hearts: [18, -18, 68, -4], bar: [229, -13, 299, -7], label: [104, -37, 165, -21], value: [179, -52, 203, -7] },
};
const SIDES = ['left', 'right', 'above', 'bottom', 'hud'] as const;
/** This many cells that hang together (corners count) are a shape, fewer are chips: three sparks of the goblin that touch each other have 12. */
export const SHAPE = 13;
/** The most cells at one moment. Of shapes: a tip may touch the edge. Of chips: the most there are today, all players and
 *  enemies, seeds 1-60, every 4 ms; looked at enlarged, nothing looks cut there. 12 at a side: snippets of the dancer. 22 below: sparks of the goblin,
 *  which fall past the ground. More than that is a crowd, and a crowd that ends in a straight line is to be seen. */
const MOST = { left: 4, right: 4, above: 4, bottom: 4, hud: 0, 'left chips': 12, 'right chips': 12, 'above chips': 12, 'bottom chips': 22 };
export type Limit = keyof typeof MOST;
const LIMITS = Object.keys(MOST) as Limit[];
/** Enemies: shapes over the line that may stay so, with their number: looked at enlarged, and nothing looks cut off. One that does is to be mended instead. */
export const KNOWN_ENEMIES: Record<string, Partial<Record<Limit, number>>> = {
  abyssal_dragon: { bottom: 45 }, // the fire stands on the ground, only the lowest row of it is below the stage
};
export type Edges = Record<Limit, { n: number; at: string }>;
export const noEdges = (): Edges => Object.fromEntries(LIMITS.map((s) => [s, { n: 0, at: '' }])) as Edges;

/** cells around the layer that are looked at too */
const MARGIN = 80;
interface Zones {
  /** one bit for each of SIDES, for every cell of the layer and the margin */
  readonly bits: Uint8Array;
  /** the number of the moment at which a cell was painted last */
  readonly painted: Uint32Array;
  readonly width: number;
  readonly height: number;
}
const zones = new Map<string, Zones>();
/** Only few cells count, and they are the same for every attack on the same layer: so nothing has to be looked through but what is painted there. */
function zonesOf({ left, top, scale: k }: FxLayerFrame, stageW: number): Zones {
  const key = [left, top, k, stageW].join();
  let z = zones.get(key);
  if (z) return z;
  const [width, height] = [Math.ceil((stageW + 1 - left) / k) + 2 * MARGIN, Math.ceil((STAGE_H + 1 - top) / k) + 2 * MARGIN];
  const bits = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const [x, y] = [left + (i - MARGIN) * k, top + (j - MARGIN) * k];
      const hud = Object.values(HUD[stageW]).some(([x0, y0, x1, y1]) => x < x1 && x + k > x0 && y < y1 && y + k > y0);
      const on = { left: x < k, right: x + k > stageW - k, above: y < -OVERFLOW_TOP + k, bottom: y + k > STAGE_H - k, hud };
      SIDES.forEach((side, s) => on[side] && (bits[j * width + i] |= 1 << s));
    }
  }
  zones.set(key, (z = { bits, painted: new Uint32Array(width * height), width, height }));
  return z;
}

let moment = 0;
/** The worst moment of these effects at each edge, kept in `worst`; `label` says in what scene. */
export function measureEdges(worst: Edges, fx: readonly FxDrawable[], frame: FxLayerFrame, stageW: number, times: Iterable<number>, label: (now: number) => string): void {
  const { bits, painted, width, height } = zonesOf(frame, stageW);
  const seen = new Set<number>();
  // Most moments have nothing at an edge. Only where there is something is the whole picture kept, to tell shapes from chips: that needs a second
  // drawing, unless there was something the moment before.
  let keep = false;
  const target = {
    put(x: number, y: number, c: number) {
      const [i, j] = [Math.floor(x) + MARGIN, Math.floor(y) + MARGIN];
      if (!c || i < 0 || j < 0 || i >= width || j >= height) return;
      const cell = j * width + i;
      if (keep) painted[cell] = moment;
      if (bits[cell]) seen.add(cell);
    },
  };
  const around = [1, -1, width, -width, width + 1, width - 1, 1 - width, -1 - width];
  const inShape = (cell: number): boolean => {
    const part = [cell];
    for (const p of part) for (const d of around) if (painted[p + d] === moment && !part.includes(p + d) && part.push(p + d) >= SHAPE) return true;
    return false;
  };
  for (const now of times) {
    moment++;
    const draw = () => {
      for (const f of fx) if (!f.isDone(now)) f.draw(target, now);
    };
    draw();
    const again = seen.size > 0 && !keep;
    keep = seen.size > 0;
    if (again) draw();
    if (!keep) continue;
    const counts: Partial<Record<Limit, number>> = {};
    for (const cell of seen) {
      const chip = !inShape(cell);
      SIDES.forEach((side, s) => {
        const limit = chip && side !== 'hud' ? (`${side} chips` as const) : side;
        if (bits[cell] & (1 << s)) counts[limit] = (counts[limit] ?? 0) + 1;
      });
    }
    for (const limit of LIMITS) if ((counts[limit] ?? 0) > worst[limit].n) worst[limit] = { n: counts[limit]!, at: label(now) };
    seen.clear();
  }
}

/** every picture of a 60 Hz screen */
const STEP_MS = 16;
/** One seed against everybody, and more of them where there is the least room: loose pieces fly another way each time. In the game all seeds
 *  occur; these are the ones that came out worst for some player or enemy among 1-30 (zz_edges.ts of fx-measure tries all of those). */
const SEED = 7;
const MORE_SEEDS = [1, 10, 21, 25];

interface Scene {
  fx: readonly FxDrawable[];
  frame: FxLayerFrame;
  /** where it lands, layer pixels */
  target: { x: number; y: number };
  /** a spell looks the same until it is let go, whoever stands there: that part is measured once for each layer. Not so a gun, whose sight is on the target */
  letGo: number | null;
  from: number;
  to: number;
  impactMs: number;
}
export function* every(from: number, to: number, step: number): Generator<number> {
  for (let t = from; t < to; t += step) yield t;
}

/** dir: which way the attack goes on the stage, 1 = right */
function edgesOf(dir: 1 | -1, others: readonly string[], scene: (other: string, stageW: number, seed: number) => Scene, step: number, seeds: readonly number[]): Edges {
  const worst = noEdges();
  const done = new Set<string>();
  /** true for the first time only */
  const first = (...parts: (string | number)[]) => {
    const key = parts.join();
    return !done.has(key) && !!done.add(key);
  };
  for (const stageW of PHONES) {
    const measure = (other: string, a: Scene, seed: number) => {
      const layer = [a.frame.left, a.frame.top, a.frame.scale, stageW, seed];
      // where it lands in the same cell it is the same attack
      if (!first('all', ...layer, Math.round(a.target.x), Math.round(a.target.y))) return;
      const from = a.letGo !== null && !first('charge', ...layer) ? a.letGo : a.from;
      measureEdges(worst, a.fx, a.frame, stageW, every(from, a.to, step), (now) => `${other}, ${stageW} px, ${Math.round(now - a.impactMs)} ms from the impact, seed ${seed}`);
    };
    const at = others.map((other) => {
      const a = scene(other, stageW, SEED);
      measure(other, a, SEED);
      return { other, x: a.frame.left + a.target.x * a.frame.scale, y: a.frame.top + a.target.y * a.frame.scale };
    });
    const most = (far: (p: (typeof at)[number]) => number) => at.reduce((a, b) => (far(b) > far(a) ? b : a)).other;
    // the one with the least room behind it, the lowest and the highest
    const tight = new Set([most((p) => dir * p.x), most((p) => p.y), most((p) => -p.y)]);
    for (const other of tight) for (const seed of seeds) measure(other, scene(other, stageW, seed), seed);
  }
  return worst;
}

/** A player's attack on these enemies. Not for the archer: the arrow is a picture, not an effect. */
export function playerEdges(player: string, enemies: readonly string[], step = STEP_MS, seeds = MORE_SEEDS): Edges {
  const own = PLAYER_ATTACK_FX[player as keyof typeof PLAYER_ATTACK_FX];
  const spell = own?.kind === 'cast' && !own.look.shot;
  const scene = (enemy: string, stageW: number, seed: number): Scene => {
    const a = playerScene(player, enemy, { stageW, dpr: 1, scale: playerScaleFor(enemy as EnemyType), seed });
    return { ...a, letGo: spell ? a.hitMs : null, from: a.castStartMs, to: a.overMs };
  };
  return edgesOf(1, enemies, scene, step, seeds);
}

/** An enemy's attack on these players. Not for goblin_archer: its arrow is a picture too. */
export function enemyEdges(enemy: string, players: readonly string[], step = STEP_MS, seeds = MORE_SEEDS): Edges {
  const scene = (player: string, stageW: number, seed: number): Scene => {
    const own = attackScene(enemy, player, { stageW, dpr: 1, seed });
    const a = PIXEL_ENEMIES[enemy].wave ? { ...own, ...waveOf(enemy, player, own, stageW, seed) } : own;
    return { ...a, letGo: a.castStartMs !== null ? a.hitMs : null, from: a.castStartMs ?? a.hitMs - SLASH_CONTACT_MS, to: a.impactMs + 560 };
  };
  return edgesOf(-1, players, scene, step, seeds);
}

/** One line with the numbers; chips only where there are any. */
export const edgeLine = (slug: string, edges: Edges) =>
  `${slug.padEnd(19)}${LIMITS.filter((l) => edges[l].n || !l.endsWith('chips')).map((l) => `${l} ${edges[l].n}${edges[l].n ? ` (${edges[l].at})` : ''}`).join('  ')}`;

/** What is wrong: more than MOST, or than `known` for one that is over the line already. That one may not get worse, and leaves the list once it is fixed. */
export function edgeFaults(edges: Edges, known: Partial<Record<Limit, number>> = {}): string[] {
  return LIMITS.flatMap((limit) => {
    const [{ n, at }, over] = [edges[limit], known[limit]];
    if (n > (over ?? MOST[limit])) return [`${limit}: ${n} px, at most ${over ?? MOST[limit]} (${at})`];
    return over !== undefined && n <= MOST[limit] ? [`${limit}: ${n} px, this is fine now: take it out of KNOWN`] : [];
  });
}
