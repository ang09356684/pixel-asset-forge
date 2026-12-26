/**
 * Seeded randomness. Effects are pure functions of (time, params, seed): every random number
 * comes from hashing integers, so the same particle `i` gets the same numbers on every frame and
 * every replay. Never Math.random().
 */

/** 32-bit integer hash of up to four integers (murmur3-style finaliser). */
export function hash32(a: number, b = 0, c = 0, d = 0): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77) ^ Math.imul(c | 0, 0xc2b2ae3d) ^ Math.imul(d | 0, 0x27d4eb2f)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Uniform [0, 1) for the given integers. */
export function rand01(a: number, b = 0, c = 0, d = 0): number {
  return hash32(a, b, c, d) / 4294967296;
}

/** Uniform [lo, hi) for the given integers. */
export function randRange(lo: number, hi: number, a: number, b = 0, c = 0, d = 0): number {
  return lo + (hi - lo) * rand01(a, b, c, d);
}

/** mulberry32: a small sequential PRNG, for building fixed tables from a seed. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise in [0, 1) on an integer lattice (bilinear, smoothstep weights). */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const v00 = rand01(seed, xi, yi);
  const v10 = rand01(seed, xi + 1, yi);
  const v01 = rand01(seed, xi, yi + 1);
  const v11 = rand01(seed, xi + 1, yi + 1);
  const a = v00 + (v10 - v00) * sx;
  const b = v01 + (v11 - v01) * sx;
  return a + (b - a) * sy;
}
