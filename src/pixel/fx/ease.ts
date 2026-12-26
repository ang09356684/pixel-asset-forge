/** Easing and time-window helpers. All pure. */

export const TAU = Math.PI * 2;

export const clamp01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/** Progress 0..1 of t inside the window [t0, t1] (clamped). */
export const seg = (t: number, t0: number, t1: number): number => (t1 <= t0 ? (t >= t1 ? 1 : 0) : clamp01((t - t0) / (t1 - t0)));

/** 0 → 1 → 0 over [t0, t1]. */
export const bump = (t: number, t0: number, t1: number): number => (t <= t0 || t >= t1 ? 0 : Math.sin(Math.PI * seg(t, t0, t1)));

export const smoothstep = (u: number): number => {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
};
export const inQuad = (u: number): number => clamp01(u) ** 2;
export const outQuad = (u: number): number => 1 - (1 - clamp01(u)) ** 2;
export const outCubic = (u: number): number => 1 - (1 - clamp01(u)) ** 3;
export const inCubic = (u: number): number => clamp01(u) ** 3;
export const outExpo = (u: number): number => (u >= 1 ? 1 : 1 - 2 ** (-10 * clamp01(u)));
export const inOutSine = (u: number): number => -(Math.cos(Math.PI * clamp01(u)) - 1) / 2;
/** Overshoot then settle; s = 1.70158 is the classic amount. */
export const outBack = (u: number, s = 1.70158): number => {
  const x = clamp01(u) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
};

/** Angle wrapped to [0, TAU). */
export const wrapAngle = (a: number): number => {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
};
