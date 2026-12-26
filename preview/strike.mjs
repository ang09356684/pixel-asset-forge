// Where in a row of effect pictures (one every 16 ms) the blow starts, read from the pixels alone. strike.test.ts holds it
// against the step in which the bar goes down or the heart is lost; strike.test.ts proves on attacks drawn two steps early and late that this notices.
//
// Counting the pixels of the whole picture does not do: a missile gains and loses a few in every step (ribbons, sparks, a turning star), so a
// late blow passes by chance, and the steam that clears at the other end or the next star on its way hides a right one. So:
//   flash   white comes in round the point aimed at, and in the same step white goes past it, into the body. A missile or a blade on its way
//           does the first only, and what is left behind it the second hardly ever. The start is the first step that does nearly as much of
//           both as any step near it
//   new     no flash at all (huntress): pixels in the box of whoever is hit where nothing has been drawn in the last eight steps, and that did
//           not come along with the missile. What a missile leaves behind lies on the way it came, so its trail never counts
//   through two enemies that neither does for (OWN_START): the moment at which enough is drawn at a point of theirs, in any colour
// Measured without a browser on every player and enemy, 390 and 360 px, two moments between two pictures, the point aimed at up to a cell off:
// no right attack is refused, none of those drawn one or two steps off passes (strike.test.ts: a part of that, on every run).

/** the part of an effect picture this looks at: 0 nothing, 1 a colour, 2 white (the top step of every ramp); row by row */
export const cellsOf = (w, h, digits) => ({ w, h, cells: Uint8Array.from(digits, Number) });

/** cells to each side of the point aimed at: the flash, but not what else is in the air */
const ROUND = 16;
/** nearly as much: this part of the most; under FLASH cells there is no flash */
const [PART, FLASH] = [0.6, 15];
/** steps before and after the damage in which the start is looked for */
const AROUND = 4;
const BEFORE = 8;
/** cells: this close to where the missile was, it may be something of its own (sparks, chips, steam, a ribbon) */
const ASIDE = 6;
/** more new cells than this are a blow (huntress 36; in flight 1 at most) */
const NEW = 20;

/**
 * How many cells of the last picture are new, in the box [x0, y0, x1, y1]: away (by more than ASIDE) from everything drawn in the pictures
 * before it, and from where that would be had it moved on with the missile. `pictures`: oldest first, itself last.
 */
export function fresh(pictures, [x0, y0, x1, y1], forward = 1) {
  const [b, a] = [pictures.at(-1), pictures.at(-2)];
  const { w, h } = b;
  const points = (p) => [...p.cells.keys()].filter((i) => p.cells[i]).map((i) => [i % w, Math.floor(i / w)]);
  const drawn = points(b);
  // how the missile moved: the shift that explains most of what does not stand where it stood (a cloud of steam behind it does)
  const moved = drawn.filter(([x, y]) => !a.cells[y * w + x]);
  let [sx, sy, most] = [0, 0, -1];
  for (let dy = -10; dy <= 10; dy++) {
    for (let far = -10; far <= 30; far++) {
      const dx = far * forward;
      let n = 0;
      for (const [x, y] of moved) if (x - dx >= 0 && x - dx < w && y - dy >= 0 && y - dy < h && a.cells[(y - dy) * w + x - dx]) n++;
      if (n > most) [sx, sy, most] = [dx, dy, n];
    }
  }
  const known = new Uint8Array(w * h);
  const mark = (x, y) => {
    for (let v = Math.max(0, y - ASIDE); v <= Math.min(h - 1, y + ASIDE); v++) known.fill(1, v * w + Math.max(0, x - ASIDE), v * w + Math.min(w, x + ASIDE + 1));
  };
  for (const [x, y] of points(a)) mark(x + sx, y + sy);
  for (const p of pictures.slice(0, -1)) for (const [x, y] of points(p)) mark(x, y);
  return drawn.filter(([x, y]) => x >= x0 && x < x1 && y >= y0 && y < y1 && !known[y * w + x]).length;
}

/** What is drawn (from `least` on: 1 = everything, 2 = white) round the point aimed at; `weight` of a cell by how far past that point it is */
const round = ({ w, cells }, aim, forward, least, weight) => {
  let n = 0;
  for (let i = 0; i < cells.length; i++) {
    const past = ((i % w) - aim.x) * forward;
    if (cells[i] >= least && Math.abs(past) <= ROUND && Math.abs(Math.floor(i / w) - aim.y) <= ROUND) n += weight(past);
  }
  return n;
};

/**
 * How many steps after the damage the blow starts (0 = in the same step, as it must; negative = too early), or null when no start is seen.
 * `pictures[damage]` is the step in which the bar goes down, `aim` the point aimed at and `box` the box of whoever is hit, both in cells;
 * `forward` is 1 when the attack goes to the right, -1 to the left.
 */
export function strikeAt(pictures, damage, aim, box, forward = 1) {
  const from = Math.max(1, damage - AROUND), to = Math.min(pictures.length - 1, damage + AROUND);
  const steps = Array.from({ length: to - from + 1 }, (_, k) => from + k);
  const near = pictures.map((p) => round(p, aim, forward, 2, () => 1)), past = pictures.map((p) => round(p, aim, forward, 2, (f) => (f >= 0 ? 1 : 0)));
  const rise = (n, i) => Math.max(0, n[i] - n[i - 1]);
  const flash = (i) => Math.sqrt(rise(near, i) * rise(past, i));
  const most = Math.max(...steps.map(flash));
  const at = most >= FLASH ? steps.find((i) => flash(i) >= PART * most) : steps.find((i) => fresh(pictures.slice(Math.max(0, i - BEFORE), i + 1), box, forward) > NEW);
  return at === undefined ? null : at - damage;
}

/**
 * How many steps after the damage (a fraction: between two pictures) `much` is drawn past a point, in any colour, each cell counted by how far
 * past it is; null when it never is that much
 */
export function throughAt(pictures, damage, aim, much, forward = 1) {
  const n = pictures.map((p) => round(p, aim, forward, 1, (f) => Math.max(0, f + 1)));
  const i = n.findIndex((v) => v >= much);
  return i < 1 ? null : i - (n[i] - much) / (n[i] - n[i - 1]) - damage;
}

/**
 * Enemies whose blow has no flash that stands out. down: the point looked at, cells below the one aimed at; much: see throughAt; from, to: where
 * the moment may lie, in steps after the damage. A new row needs its reason, and strike.test.ts has to pass with it.
 */
export const OWN_START = {
  // his blade runs on into the body in the very step before the star of the blow opens: measured -0.9 to -0.2
  undead_knight: { down: 0, much: 280, from: -1, to: 0 },
  // a stream of fire, which only grows; what the blow adds is the fire on the ground, from 30 ms after it on: measured 0.1 to 1.2
  abyssal_dragon: { down: 36, much: 100, from: -0.25, to: 1.5 },
};

/** An enemy's blow (to the left): `at` = steps after the damage or null, `ok` = where it must be, `must` in words */
export function enemyBlow(enemy, pictures, damage, aim, box) {
  const own = OWN_START[enemy];
  const at = own ? throughAt(pictures, damage, { x: aim.x, y: aim.y + own.down }, own.much, -1) : strikeAt(pictures, damage, aim, box, -1);
  return { at, ok: at !== null && (own ? at >= own.from && at <= own.to : at === 0), must: own ? `${own.from} to ${own.to}` : '0' };
}
