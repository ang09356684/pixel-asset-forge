import { describe, expect, it } from 'vitest';
import { buildAction, buildPixelCharacter, frameIndexAt, hurtPeakFrame, RawPixelManifest } from './manifest';
import { actionBox, aimFlight, pixelBody, projectileSpawnBox, showcaseBox, unionBox } from './layout';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from './registry';
import { getEnemyDef } from '../enemyDefs';

const raw = (over: Partial<RawPixelManifest> = {}): RawPixelManifest => ({
  schema: 'math-grid.pixel-sprite.v2',
  slug: 'test',
  side: 'player',
  facing: 'right',
  bodyHeightRows: 80,
  actions: {
    idle: { image: 'idle.png', cell: [57, 80], columns: 8, frames: 2, durationsMs: [250, 250], anchor: [20.5, 80], loop: true, events: [] },
    attack: {
      image: 'attack.png', cell: [107, 99], columns: 8, frames: 4, durationsMs: [55, 150, 45, 70],
      anchor: [20.5, 99], loop: false, events: [{ name: 'hit', atMs: 205 }],
    },
  },
  projectile: {
    image: 'projectile.png', cell: [63, 8], columns: 1, frames: 1, durationsMs: [1000], loop: true,
    spawn: { event: 'hit', fromFrame: 1, releaseFrame: 2, cellPos: [44, 34] }, trailColours: ['#fefcf8'],
  },
  ...over,
});

describe('pixel manifest timeline', () => {
  it('finds the frame that contains a time', () => {
    const a = buildAction(raw().actions.attack!, 'a.png');
    expect(a.startsMs).toEqual([0, 55, 205, 250]);
    expect(a.totalMs).toBe(320);
    expect(frameIndexAt(a.startsMs, a.totalMs, 0)).toBe(0);
    expect(frameIndexAt(a.startsMs, a.totalMs, 54.9)).toBe(0);
    expect(frameIndexAt(a.startsMs, a.totalMs, 55)).toBe(1);
    expect(frameIndexAt(a.startsMs, a.totalMs, 204)).toBe(1);
    expect(frameIndexAt(a.startsMs, a.totalMs, 205)).toBe(2);
    expect(frameIndexAt(a.startsMs, a.totalMs, 10_000)).toBe(3);
  });

  it('puts an event on the frame whose start it falls into (the first frame without the arrow)', () => {
    const a = buildAction(raw().actions.attack!, 'a.png');
    expect(a.events).toEqual([{ name: 'hit', atMs: 205, frame: 2 }]);
  });

  it('builds a character with urls and a projectile spec', () => {
    const c = buildPixelCharacter(raw(), (f) => `/x/${f}`);
    expect(c.actions.idle.url).toBe('/x/idle.png');
    expect(c.actions.hurt).toBeUndefined();
    expect(c.projectile?.cellPos).toEqual([44, 34]);
    expect(c.projectile?.image.url).toBe('/x/projectile.png');
  });

  it('rejects a manifest without its images or with another schema', () => {
    expect(() => buildPixelCharacter(raw(), () => undefined)).toThrow(/missing image/);
    expect(() => buildPixelCharacter(raw({ schema: 'other' }), (f) => f)).toThrow(/schema/);
  });

  it('holds the longest hurt frame as the peak pose', () => {
    const a = buildAction(
      { image: 'h.png', cell: [1, 1], columns: 6, frames: 6, durationsMs: [40, 70, 60, 120, 70, 60], anchor: [0, 0], loop: false, events: [] },
      'h.png',
    );
    expect(hurtPeakFrame(a)).toBe(3);
  });
});

describe('pixel layout', () => {
  const c = buildPixelCharacter(raw(), (f) => f);

  it('places a cell by its feet anchor with whole CSS px, mirrored when flipped', () => {
    expect(actionBox(c.actions.attack, 2, 47, 181, false)).toEqual({ left: 6, top: -17, width: 214, height: 198 });
    // flipped: the anchor mirrors, so the feet stay at x = 300
    const f = actionBox(c.actions.attack, 2, 300, 181, true);
    expect(f.left + (107 - 20.5) * 2).toBe(300);
  });

  it('keeps the feet still across actions with different cells', () => {
    const idle = actionBox(c.actions.idle, 2, 47, 181, false);
    const attack = actionBox(c.actions.attack, 2, 47, 181, false);
    expect(idle.left + 20.5 * 2).toBe(attack.left + 20.5 * 2);
    expect(idle.top + idle.height).toBe(attack.top + attack.height);
  });

  it('spawns the projectile on the arrow drawn in the attack cell', () => {
    expect(projectileSpawnBox(c, 2, 47, 181, false)).toEqual({ left: 6 + 88, top: -17 + 68, width: 126, height: 16 });
    // mirrored: the arrow sits at the mirrored column
    const m = projectileSpawnBox(c, 2, 300, 181, true)!;
    const atk = actionBox(c.actions.attack, 2, 300, 181, true);
    expect(m.left).toBe(atk.left + (107 - 44 - 63) * 2);
  });

  it('times a shortened arrow as if it still had its old length, and still flies its tip to the target', () => {
    for (const centerX of [240, 288, 401]) {
      const body = { centerX, top: 93, bottom: 175 };
      const old = aimFlight({ left: 94, top: 51, width: 126, height: 16 }, false, body, 2);
      const short = aimFlight({ left: 94, top: 51, width: 82, height: 16 }, false, body, 2, 22);
      expect(short.durationMs).toBe(old.durationMs);
      expect(short.to.left + 82).toBe(old.to.left + 126);
    }
  });

  it('flies in whole sprite pixels, horizontally when the target body covers the arrow height', () => {
    const spawn = { left: 94, top: 51, width: 126, height: 16 };
    const body = { centerX: 288, top: 21, bottom: 181 };
    const f = aimFlight(spawn, false, body, 2);
    expect(f.to.top).toBe(51);
    expect(f.to.left - spawn.left).toBe(288 - 220);
    expect((f.to.left - spawn.left) % 2).toBe(0);
    expect(f.durationMs).toBeGreaterThan(0);
  });

  it('aims down at a short target and always travels forward', () => {
    const spawn = { left: 94, top: 51, width: 126, height: 16 };
    const low = aimFlight(spawn, false, { centerX: 288, top: 93, bottom: 175 }, 2);
    expect(low.to.top).toBeGreaterThan(51);
    const close = aimFlight(spawn, false, { centerX: 150, top: 21, bottom: 181 }, 2);
    expect(close.to.left).toBeGreaterThan(spawn.left);
  });

  it('measures the body from the idle cell and the master height', () => {
    expect(pixelBody(c, 2, 47, 181, false)).toEqual({ centerX: 47 + 16, top: 21, bottom: 181 });
  });

  it('frames previews around every action', () => {
    expect(unionBox([c.actions.idle, c.actions.attack], 3)).toEqual({ width: 321, height: 297, footX: 62, footY: 297 });
  });

  it('stands every player in the middle of the confirm screen, however far the weapon reaches', () => {
    for (const [slug, { actions: { idle, attack } }] of Object.entries(PIXEL_PLAYERS)) {
      const [box, union] = [showcaseBox(idle, attack, 3, false), unionBox([idle, attack], 3)];
      const cellCentre = box.footX + (idle.cell[0] / 2 - idle.anchor[0]) * 3;
      expect(Math.abs((box.footX + cellCentre) / 2 - box.width / 2), slug).toBeLessThanOrEqual(0.5);
      expect(box.width % 2, slug).toBe(0);
      expect(box.width - union.width, slug).toBeLessThanOrEqual(1); // the scale is chosen with the same width
      expect([box.height, box.footY], slug).toEqual([union.height, union.footY]);
    }
  });
});

describe('imported characters', () => {
  it('loads every manifest under game-ready/player with idle and attack', () => {
    for (const [slug, ch] of Object.entries(PIXEL_PLAYERS)) {
      expect(ch.slug).toBe(slug);
      expect(ch.actions.idle.frames).toBeGreaterThan(0);
      expect(ch.actions.attack.events.length).toBeGreaterThan(0);
    }
  });

  it('archer releases on the first drawing after the full draw', () => {
    const a = PIXEL_PLAYERS.archer;
    expect(a).toBeDefined();
    const hit = a.actions.attack.events.find((e) => e.name === 'hit')!;
    expect(hit.frame).toBe(a.projectile!.releaseFrame);
    expect(a.projectile!.fromFrame).toBe(hit.frame - 1);
  });

  it('goblin_archer is an enemy facing left that releases its own arrow on the hit drawing', () => {
    const g = PIXEL_ENEMIES.goblin_archer;
    expect(g).toBeDefined();
    expect(g.facing).toBe('left');
    expect(g.bodyHeightRows).toBeLessThan(PIXEL_PLAYERS.archer.bodyHeightRows);
    const hit = g.actions.attack.events.find((e) => e.name === 'hit')!;
    expect(hit.atMs).toBe(430);
    expect(hit.frame).toBe(g.projectile!.releaseFrame);
    expect(g.projectile!.fromFrame).toBe(hit.frame - 1);
    expect(g.projectile!.rotations?.degrees).toContain(0);
    const def = getEnemyDef('goblin_archer');
    expect(def.sprite).toBe(g);
    expect(def.attackKind).toBe('ranged');
  });
});
