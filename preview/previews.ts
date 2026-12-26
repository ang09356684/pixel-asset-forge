// What the preview tools share: effects and drawings that are not in the game yet, where the faces are, and labels on the pictures.
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './disk';
import { atlas, type Rgba } from './stage_sim';
import { buildPixelCharacter, type PixelAction, type RawPixelManifest } from '../src/pixel/manifest';
import { WAITING_PLAYER_FX } from '../src/pixel/fx/preview/waitingPlayers';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { ENEMY_DEFS } from '../src/enemyDefs';

// the rows of a character that is not in the game yet: any *_tables.ts next to this file (work copies only, never committed; see preview_test.config.ts)
import.meta.glob('./*_tables.ts', { eager: true });

export function fail(why: string): never {
  console.error(why);
  process.exit(1);
}

/** `mode outDir name=value …`; a name the mode does not know is an error, not something to pass over in silence */
export function readArgs(known: Record<string, string>): { mode: string; out: string; opt: Record<string, string> } {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const [mode, out] = args.filter((a) => !a.includes('='));
  const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
  if (!mode || !(mode in known)) fail(`modes: ${Object.keys(known).join(' | ')}`);
  if (!out) fail(`${mode}: which folder do the pictures go to?`);
  const names = known[mode].split(' ');
  const wrong = Object.keys(opt).filter((n) => !names.includes(n));
  if (wrong.length) fail(`${mode} does not know ${wrong.map((n) => `${n}=`).join(' ')}; it knows ${names.map((n) => `${n}=`).join(' ')}`);
  return { mode, out: path.resolve(out), opt };
}

/** stand-in drawings take the place of the game's, in memory: <dir>[,<dir>], each with a manifest.json; the attack of a player who waits for his sprites comes with them */
export function readStandins(dirs: string | undefined, onlyEnemiesWithDefs = false): void {
  for (const d of dirs?.split(',') ?? []) {
    const dir = path.resolve(d);
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as RawPixelManifest;
    // the game's tests go through every drawing: an enemy with no row in ENEMY_DEFS yet has no hearts, speed or defeat for them
    if (onlyEnemiesWithDefs && raw.side === 'enemy' && !(raw.slug in ENEMY_DEFS)) {
      console.log(`stand-in ${raw.slug}: no row in ENEMY_DEFS, the tests leave its drawings out (its rows of the effect tables are tested)`);
      continue;
    }
    const all: Record<string, ReturnType<typeof buildPixelCharacter>> = raw.side === 'player' ? PIXEL_PLAYERS : PIXEL_ENEMIES;
    all[raw.slug] = buildPixelCharacter(raw, (f) => path.relative(REPO, path.join(dir, f)));
    const slug = raw.slug as keyof typeof WAITING_PLAYER_FX;
    (PLAYER_ATTACK_FX as typeof WAITING_PLAYER_FX)[slug] ??= WAITING_PLAYER_FX[slug]; // a row of a *_tables.ts comes first
    delete WAITING_PLAYER_FX[slug];
  }
}

export type FaceBox = readonly [number, number, number, number];
/** faces in the players' idle cells: x0, y0, x1, y1 */
export const FACES: Record<string, FaceBox> = {
  alchemist: [21, 14, 32, 24],
  arcanist: [23, 20, 33, 28],
  archer: [31, 12, 41, 22],
  assassin: [24, 14, 33, 22],
  astronomer: [27, 18, 35, 27],
  bard: [21, 12, 32, 23],
  hacker: [23, 15, 34, 26],
  huntress: [26, 16, 36, 25],
  martial_artist: [21, 15, 32, 23],
  necromancer: [35, 13, 44, 25],
  ninja: [29, 18, 39, 28],
  rogue: [22, 13, 28, 20],
  dragoon: [26, 12, 36, 20],
  dancer: [23, 13, 31, 26],
  ballista_engineer: [18, 15, 28, 22],
  steamwright: [18, 11, 31, 21],
  priestess: [20, 16, 28, 25],
  samurai: [25, 11, 35, 20],
  scholar: [19, 14, 28, 21],
  shadowmancer: [27, 19, 36, 27],
  valkyrie: [25, 14, 35, 23],
  sniper: [21, 14, 30, 23],
  sorceress: [29, 22, 38, 30],
  spellblade: [41, 15, 49, 23],
  summoner: [25, 16, 35, 26],
};

/** how far the head of the idle drawing moved from the feet anchor (cells) in each drawing of another action, found by looking for the same colours; `off` = the share that differs there. `far`: an attack may take the head further than a hurt does (a deep lunge: 24 cells down) */
export function headMoves(idle: PixelAction, to: PixelAction, [x0, y0, x1, y1]: FaceBox, far = false): { dx: number; dy: number; off: number }[] {
  const [side, up, down] = far ? [28, 12, 32] : [16, 6, 14];
  const at = (a: PixelAction, f: number, x: number, y: number) => {
    const [w, h] = a.cell;
    if (x < 0 || y < 0 || x >= w || y >= h) return [0, 0, 0, 0];
    const s = atlas(a.url);
    const i = ((Math.floor(f / a.columns) * h + y) * s.width + (f % a.columns) * w + x) * 4;
    return [s.data[i], s.data[i + 1], s.data[i + 2], s.data[i + 3]];
  };
  const [ox, oy] = [Math.round(to.anchor[0] - idle.anchor[0]), Math.round(to.anchor[1] - idle.anchor[1])];
  return Array.from({ length: to.frames }, (_, f) => {
    let best = { dx: 0, dy: 0, off: 1 };
    let least = Infinity;
    for (let dy = -up; dy <= down; dy++) for (let dx = -side; dx <= side; dx++) {
      let off = 0.01 * Math.hypot(dx, dy);
      for (let y = y0 - 5; y < y1; y++) for (let x = x0 - 4; x < x1 + 2; x++) {
        const [a, b] = [at(idle, 0, x, y), at(to, f, x + ox + dx, y + oy + dy)];
        off += a[3] !== b[3] ? 1 : a[3] ? Math.min(1, (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 160) : 0;
      }
      if (off < least) [least, best] = [off, { dx, dy, off: off / ((y1 - y0 + 5) * (x1 - x0 + 6)) }];
    }
    return best;
  });
}

/** capitals of 3 x 5 dots, one octal digit a row */
const GLYPHS: Record<string, string> = Object.fromEntries(
  ('A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 J11152 K55655 L44447 M57755 N75555 O25552 P65644 Q25563 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 Z71247 ' +
    '075557 126227 261247 361216 455711 574616 634652 771222 825252 925316 _00007 -00700 +02720 %51245 .00002 :02020 /11244 ,00024 (12221 )42224 =07070').split(' ').map((g) => [g[0], g.slice(1)]),
);
export function label(dst: Rgba, text: string, x: number, y: number, k = 2, rgb: readonly [number, number, number] = [240, 240, 235]): void {
  [...text.toUpperCase()].forEach((ch, n) => [...(GLYPHS[ch] ?? '00000')].forEach((row, j) => [4, 2, 1].forEach((bit, i) => {
    if (!(Number(row) & bit)) return;
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) {
      const [px, py] = [x + (n * 4 + i) * k + u, y + j * k + v];
      if (px >= 0 && py >= 0 && px < dst.width && py < dst.height) dst.data.set([...rgb, 255], (py * dst.width + px) * 4);
    }
  })));
}
