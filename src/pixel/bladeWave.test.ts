import { describe, expect, it } from 'vitest';
import { buildPixelCharacter, type RawPixelManifest } from './manifest';
import { actionBox, enemyFootMaxX, PIXEL_GROUND_PX } from './layout';
import {
  cellToLayer,
  trackUntilArrival,
  WAVE_FLIGHT_MAX_MS,
  WAVE_FLIGHT_MIN_MS,
  waveFlightMs,
  waveHalfHeight,
  waveStart,
  waveTarget,
  withFirstImpact,
} from './attackStyle';
import { alignedLayerOrigin } from './fx/geometry';
import { PixelBuffer, PixelRecorder } from './fx/buffer';
import { RAMPS, unpack } from './fx/color';
import { BladeWave, WAVE_FIZZLE_MS } from './fx/effects/bladeWave';

/** A 76-row enemy that swings on the spot: blade tip at the front of the hit drawing, 40 rows above the ground. */
const raw = (over: Partial<RawPixelManifest> = {}): RawPixelManifest => ({
  schema: 'math-grid.pixel-sprite.v2',
  slug: 'wave_test',
  side: 'enemy',
  facing: 'left',
  bodyHeightRows: 76,
  actions: {
    idle: { image: 'idle.png', cell: [60, 76], columns: 8, frames: 1, durationsMs: [500], anchor: [32, 76], loop: true, events: [] },
    attack: {
      image: 'attack.png', cell: [90, 84], columns: 8, frames: 3, durationsMs: [300, 120, 200],
      anchor: [55, 84], loop: false, events: [{ name: 'hit', atMs: 300 }],
    },
  },
  projectile: null,
  attackStyle: 'wave',
  wave: { tip: [2, 44], ramp: 'blood', hitFrame: 1 },
  ...over,
});
const build = (over: Partial<RawPixelManifest> = {}) => buildPixelCharacter(raw(over), (f) => `/x/${f}`);

/** The battle scene's geometry for this enemy on a stage of width w (185 px high, 2x), player body 160 px tall. */
function scene(w: number, tip: readonly [number, number] = [2, 44]) {
  const c = build();
  const S = 2;
  const footY = 185 - PIXEL_GROUND_PX;
  const foot = Math.min(Math.round(0.86 * w), enemyFootMaxX(c, S, w));
  const box = actionBox(c.actions.attack, S, foot, footY, false);
  const o = alignedLayerOrigin(box.left, box.top, S, 0, -40);
  const frame = { left: o.left, top: o.top, scale: S };
  const body = { centerX: 63, top: footY - 160, bottom: footY };
  const half = waveHalfHeight(c.bodyHeightRows);
  const tipL = cellToLayer(box, frame, c.actions.attack.cell[0], tip, false);
  const from = waveStart(tipL, frame, footY, half);
  const to = waveTarget(from, body, frame, footY, half);
  const flightMs = waveFlightMs(Math.hypot(to.x - from.x, to.y - from.y) * S);
  const wave = new BladeWave({ startMs: 1000, from, target: to, flightMs, dir: -1, halfHeight: half, ramp: RAMPS.blood, seed: 4 });
  return { box, frame, footY, body, half, tipL, from, to, flightMs, wave };
}

const pixelsAt = (wave: BladeWave, now: number) => {
  const rec = new PixelRecorder();
  wave.draw(rec, now);
  return [...rec.pixels.entries()].map(([k, colour]) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y, colour };
  });
};

describe('attackStyle wave in the manifest', () => {
  it('needs a hit event, the blade tip inside the attack cell and a known ramp; it has no projectile', () => {
    const c = build();
    expect(c.attackStyle).toBe('wave');
    expect(c.wave).toEqual({ tip: [2, 44], ramp: 'blood' });
    expect([c.projectile, c.cast, c.melee]).toEqual([null, null, null]);
    expect(() => build({ wave: undefined })).toThrow(/wave.tip and wave.ramp/);
    expect(() => build({ wave: { tip: [90, 44], ramp: 'blood' } })).toThrow(/outside the 90x84 attack cell/);
    expect(() => build({ wave: { tip: [2, -1], ramp: 'blood' } })).toThrow(/outside/);
    expect(() => build({ wave: { tip: [2, 44], ramp: 'crimson' } })).toThrow(/unknown wave ramp/);
    expect(() => build({ wave: { tip: [2, 44], ramp: 'blood', hitFrame: 0 } })).toThrow(/read from drawing 0 but hit is drawing 1/);
    const noHit = raw();
    noHit.actions.attack!.events = [];
    expect(() => buildPixelCharacter(noHit, (f) => f)).toThrow(/needs a hit event/);
  });
  it('is refused for players (the battle scene would never throw or land it)', () => {
    expect(() => build({ side: 'player' })).toThrow(/only wired for enemies/);
  });
});

describe('the blade wave on the stage', () => {
  it('starts on the blade tip cell and is already drawn there at time 0', () => {
    for (const w of [307, 335, 452]) {
      const s = scene(w);
      expect(s.from).toEqual(s.tipL);
      expect(s.frame.left + s.from.x * 2).toBe(s.box.left + 2 * 2);
      expect(s.frame.top + s.from.y * 2).toBe(s.box.top + 44 * 2);
      expect(s.wave.stateAt(999).phase).toBe('pending');
      expect(pixelsAt(s.wave, 999)).toEqual([]);
      expect(s.wave.stateAt(1000)).toMatchObject({ phase: 'flight', position: s.tipL });
      expect(pixelsAt(s.wave, 1000).some((p) => p.x === s.tipL.x && p.y === s.tipL.y)).toBe(true);
    }
  });
  it('flies level to the middle of the body and lands when the flight time is over, never earlier', () => {
    for (const w of [307, 335, 452]) {
      const s = scene(w);
      expect(s.to.y).toBe(s.from.y);
      expect(Math.abs(s.frame.left + s.to.x * 2 - s.body.centerX)).toBeLessThanOrEqual(2);
      expect(s.flightMs).toBeGreaterThanOrEqual(300);
      expect(s.flightMs).toBeLessThanOrEqual(450);
      expect(s.wave.impactAtMs).toBe(1000 + s.flightMs);
      let prev = s.from.x;
      for (let t = 0; t < s.flightMs; t++) {
        const st = s.wave.stateAt(1000 + t);
        expect(st.phase).toBe('flight');
        expect(st.position!.x).toBeLessThanOrEqual(prev);
        expect(st.position!.y).toBe(s.from.y);
        prev = st.position!.x;
      }
      expect(s.wave.stateAt(1000 + s.flightMs)).toMatchObject({ phase: 'impact', position: s.to });
    }
  });
  it('keeps the flight time within 300–450 ms at any distance', () => {
    expect([WAVE_FLIGHT_MIN_MS, WAVE_FLIGHT_MAX_MS]).toEqual([300, 450]);
    expect(waveFlightMs(0)).toBe(300);
    expect(waveFlightMs(220)).toBe(400);
    expect(waveFlightMs(9999)).toBe(450);
  });
  it('is a crescent: convex side forward, a bright rim there and a dark tail', () => {
    const { wave, half } = scene(335);
    const now = 1150;
    const front = wave.stateAt(now).position!;
    const px = pixelsAt(wave, now);
    expect(Math.min(...px.map((p) => p.x))).toBe(front.x);
    const horn = px.filter((p) => p.y === front.y - half + 2).map((p) => p.x);
    expect(Math.min(...horn)).toBeGreaterThan(front.x + 4); // the horns trail behind the middle
    const colourAt = (x: number) => px.find((p) => p.x === x && p.y === front.y)?.colour;
    const light = (c: number) => unpack(c).slice(0, 3).reduce((a, b) => a + b, 0);
    expect(colourAt(front.x)).toBe(RAMPS.blood[6]);
    expect(light(colourAt(front.x + 5)!)).toBeLessThan(light(colourAt(front.x)!));
    const last = px.reduce((a, b) => (b.x > a.x ? b : a));
    expect([RAMPS.blood[1], RAMPS.blood[2]]).toContain(last.colour);
  });
  it('paints whole opaque pixels only, inside the stage, wherever the blade tip is', () => {
    for (const tip of [[2, 0], [2, 20], [2, 44], [2, 70], [2, 83]] as const) {
      const s = scene(335, tip);
      // moved up or down by at most half a crescent, so the tip stays within the crescent's height
      expect(s.from.x).toBe(s.tipL.x);
      expect(Math.abs(s.from.y - s.tipL.y)).toBeLessThanOrEqual(s.half + 1);
      const buf = new PixelBuffer(200, 120);
      for (let t = 0; t < s.flightMs + 300; t += 8) {
        buf.clear();
        s.wave.draw(buf, 1000 + t);
        for (const c of buf.data) if (c) expect(unpack(c)[3]).toBe(255);
        const b = buf.bounds();
        if (!b) continue;
        expect(s.frame.top + b.y0 * 2, `tip ${tip} t ${t}`).toBeGreaterThanOrEqual(0); // the stage's top edge
        if (t < s.flightMs) expect(s.frame.top + (b.y1 + 1) * 2).toBeLessThanOrEqual(s.footY);
      }
    }
  });
  it('always draws something from the hit drawing until well into the impact', () => {
    const s = scene(335);
    for (let t = 0; t < s.flightMs + 100; t++) expect(pixelsAt(s.wave, 1000 + t).length, `t ${t}`).toBeGreaterThan(0);
  });
});

describe('the blade wave lands once, or never when the enemy is gone', () => {
  const paint = (wave: BladeWave, cancelAt: number | null) => {
    const calls: number[] = [];
    const buf = new PixelBuffer(200, 120);
    let now = 1000;
    const d = withFirstImpact(wave, () => calls.push(now));
    for (; now < 2200 && !d.isDone(now); now += 16) {
      if (cancelAt !== null && now >= cancelAt) wave.dispel(now);
      buf.clear();
      d.draw(buf, now);
    }
    return { calls, end: now };
  };
  it('calls back on the first paint that shows it on the body', () => {
    const { wave } = scene(335);
    const { calls } = paint(wave, null);
    expect(calls.length).toBe(1);
    expect(calls[0]).toBeGreaterThanOrEqual(wave.impactAtMs!);
    expect(calls[0]).toBeLessThan(wave.impactAtMs! + 16);
  });
  it('breaks up in place and never lands when it is dispelled in flight', () => {
    const { wave } = scene(335);
    const { calls, end } = paint(wave, 1160);
    expect(calls).toEqual([]);
    expect(wave.impactAtMs).toBeNull();
    expect(end - 1160).toBeLessThanOrEqual(WAVE_FIZZLE_MS + 16);
    const at = wave.stateAt(1160).position;
    expect(wave.stateAt(1160 + 100)).toMatchObject({ phase: 'fizzle', position: at });
  });
  it('a dispel after it has landed changes nothing', () => {
    const { wave } = scene(335);
    const at = wave.impactAtMs!;
    wave.dispel(at + 1);
    expect(wave.impactAtMs).toBe(at);
    expect(wave.stateAt(at + 20).phase).toBe('impact');
  });
  it('follows the player until it arrives, then stays where it struck', () => {
    let body = { x: 30, y: 50 };
    const wave = new BladeWave({ startMs: 0, from: { x: 90, y: 50 }, target: trackUntilArrival(() => body, 300), flightMs: 300, dir: -1, halfHeight: 17, ramp: RAMPS.blood });
    body = { x: 26, y: 50 };
    expect(wave.stateAt(300)).toMatchObject({ phase: 'impact', position: { x: 26, y: 50 } });
    body = { x: 20, y: 50 }; // the hit pushes the player back
    expect(wave.stateAt(340).position).toEqual({ x: 26, y: 50 });
  });
});
