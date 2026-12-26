/**
 * Pixel rasterisers. Every shape is decided per pixel (by testing the pixel centre, or by walking
 * an integer path), so nothing is anti-aliased and every drawn pixel is a whole opaque square.
 *
 * Coordinate convention: pixel (x, y) covers [x, x+1) × [y, y+1) and its centre is (x+0.5, y+0.5).
 * Functions that take a "centre point" take continuous coordinates; pass `px + 0.5` to centre a
 * shape on pixel `px` (odd-sized, symmetric shapes).
 */
import type { PixelTarget } from './buffer';
import type { Packed } from './color';
import { TAU, wrapAngle } from './ease';

export type Paint = Packed | ((...args: number[]) => Packed);

// ─── ordered dither ─────────────────────────────────────────────────────────

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 4×4 Bayer threshold in (0, 1) for a pixel. */
export const bayer = (x: number, y: number): number => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

/** Ordered-dither mask: true when a pixel survives at the given density (0 none … 1 all). */
export const dither = (x: number, y: number, density: number): boolean => density > bayer(x, y);

/** Checkerboard mask. */
export const checker = (x: number, y: number, phase = 0): boolean => ((x + y + phase) & 1) === 0;

// ─── filled shapes ──────────────────────────────────────────────────────────

/**
 * Filled disc: pixels whose centre lies within r of (cx, cy). `paint` may be a function of the
 * normalised distance d (0 centre … 1 rim) and the pixel position.
 */
export function disc(
  buf: PixelTarget,
  cx: number,
  cy: number,
  r: number,
  paint: Packed | ((d: number, x: number, y: number) => Packed),
): void {
  if (r <= 0) return;
  if (r < 0.75) {
    const x = Math.floor(cx);
    const y = Math.floor(cy);
    buf.put(x, y, typeof paint === 'number' ? paint : paint(0, x, y));
    return;
  }
  const r2 = r * r;
  const x0 = Math.floor(cx - r);
  const x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      buf.put(x, y, typeof paint === 'number' ? paint : paint(Math.sqrt(d2) / r, x, y));
    }
  }
}

/** Filled annulus between rInner (exclusive) and rOuter (inclusive). */
export function annulus(
  buf: PixelTarget,
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  paint: Packed | ((d: number, angle: number, x: number, y: number) => Packed | 0),
): void {
  if (rOuter <= 0 || rOuter <= rInner) return;
  const ro2 = rOuter * rOuter;
  const ri2 = Math.max(0, rInner) ** 2;
  const x0 = Math.floor(cx - rOuter);
  const x1 = Math.ceil(cx + rOuter);
  const y0 = Math.floor(cy - rOuter);
  const y1 = Math.ceil(cy + rOuter);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 > ro2 || d2 <= ri2) continue;
      if (typeof paint === 'number') buf.put(x, y, paint);
      else buf.put(x, y, paint(Math.sqrt(d2) / rOuter, wrapAngle(Math.atan2(dy, dx)), x, y));
    }
  }
}

// ─── 1-pixel curves (rings, ellipses) ───────────────────────────────────────

export interface CurvePixel {
  /** offset from the centre pixel */
  readonly x: number;
  readonly y: number;
  /** curve parameter in [0, TAU): angle on the (unsquashed) circle, 0 = +x, TAU/4 = +y (down) */
  readonly g: number;
}

const roundSym = (v: number): number => (v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5));

/**
 * Remove "L corners" so a stepped path is exactly 1 pixel wide (pixel-perfect line), keeping it
 * 8-connected. Works on closed loops.
 */
export function pixelPerfect<T extends { x: number; y: number }>(pts: readonly T[], closed: boolean): T[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const keep: boolean[] = new Array(n).fill(true);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    // previous kept pixel and next pixel along the path
    let p = (i - 1 + n) % n;
    let guard = 0;
    while (!keep[p] && guard++ < n) p = (p - 1 + n) % n;
    const q = (i + 1) % n;
    const a = pts[p];
    const b = pts[i];
    const c = pts[q];
    const diag = Math.abs(a.x - c.x) === 1 && Math.abs(a.y - c.y) === 1;
    const orthoAB = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
    const orthoBC = Math.abs(b.x - c.x) + Math.abs(b.y - c.y) === 1;
    if (diag && orthoAB && orthoBC) keep[i] = false;
  }
  return pts.filter((_, i) => keep[i]);
}

const curveCache = new Map<string, readonly CurvePixel[]>();

/**
 * The pixels of a 1-pixel ellipse ring: circle of radius R squashed by (sx, sy) then rotated by
 * rot, around a centre pixel. Built by dense sampling (so it is always closed and 8-connected),
 * then thinned to a pixel-perfect line. Ordered by the curve parameter g. Cached.
 */
export function ellipsePixels(R: number, sx = 1, sy = 1, rot = 0): readonly CurvePixel[] {
  const key = `${R.toFixed(3)}|${sx.toFixed(4)}|${sy.toFixed(4)}|${rot.toFixed(4)}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const out: CurvePixel[] = [];
  if (R < 0.75) {
    out.push({ x: 0, y: 0, g: 0 });
  } else {
    const n = Math.max(24, Math.ceil(TAU * R * Math.max(sx, sy) * 6));
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      const ex = R * sx * Math.cos(g);
      const ey = R * sy * Math.sin(g);
      const x = roundSym(ex * cr - ey * sr);
      const y = roundSym(ex * sr + ey * cr);
      const last = out[out.length - 1];
      if (last && last.x === x && last.y === y) continue;
      out.push({ x, y, g });
    }
    while (out.length > 1 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  }
  const thin = Object.freeze(pixelPerfect(out, true));
  if (curveCache.size > 600) curveCache.clear();
  curveCache.set(key, thin);
  return thin;
}

/** Draw a whole ring (or the part of it that `paint` returns a colour for). */
export function ring(
  buf: PixelTarget,
  cx: number,
  cy: number,
  R: number,
  paint: Packed | ((g: number, x: number, y: number) => Packed | 0),
  sx = 1,
  sy = 1,
  rot = 0,
): void {
  const px = ellipsePixels(R, sx, sy, rot);
  const ox = Math.floor(cx);
  const oy = Math.floor(cy);
  for (const p of px) {
    const x = ox + p.x;
    const y = oy + p.y;
    buf.put(x, y, typeof paint === 'number' ? paint : paint(p.g, x, y));
  }
}

// ─── lines ──────────────────────────────────────────────────────────────────

/** Bresenham path between two pixels (inclusive), as integer points. */
export function linePixels(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  let x = Math.floor(x0);
  let y = Math.floor(y0);
  const xe = Math.floor(x1);
  const ye = Math.floor(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  const out: [number, number][] = [];
  for (let guard = 0; guard < 4096; guard++) {
    out.push([x, y]);
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return out;
}

/**
 * 1-pixel line; `paint(u)` gets the position along the line (0 start … 1 end).
 * `upTo` (0..1) draws only the first part of the line (write-on).
 */
export function line(
  buf: PixelTarget,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  paint: Packed | ((u: number, x: number, y: number) => Packed | 0),
  upTo = 1,
): void {
  const pts = linePixels(x0, y0, x1, y1);
  const n = pts.length;
  const lim = upTo >= 1 ? n : Math.ceil(n * Math.max(0, upTo));
  for (let i = 0; i < lim; i++) {
    const [x, y] = pts[i];
    buf.put(x, y, typeof paint === 'number' ? paint : paint(n > 1 ? i / (n - 1) : 0, x, y));
  }
}

/**
 * Thick line (capsule): pixels whose centre is within `halfWidth(u)` of segment a→b.
 * `paint(u, v)` gets u along the segment and v = distance / halfWidth (0 centre … 1 edge).
 */
export function capsule(
  buf: PixelTarget,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  halfWidth: number | ((u: number) => number),
  paint: Packed | ((u: number, v: number, x: number, y: number) => Packed | 0),
): void {
  const hwMax = typeof halfWidth === 'number' ? halfWidth : Math.max(halfWidth(0), halfWidth(0.5), halfWidth(1));
  const x0 = Math.floor(Math.min(ax, bx) - hwMax - 1);
  const x1 = Math.ceil(Math.max(ax, bx) + hwMax + 1);
  const y0 = Math.floor(Math.min(ay, by) - hwMax - 1);
  const y1 = Math.ceil(Math.max(ay, by) + hwMax + 1);
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax;
      const py = y + 0.5 - ay;
      const u = len2 > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / len2)) : 0;
      const dx = px - u * vx;
      const dy = py - u * vy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const hw = typeof halfWidth === 'number' ? halfWidth : halfWidth(u);
      if (hw < 0.35 || d > hw) continue;
      buf.put(x, y, typeof paint === 'number' ? paint : paint(u, hw > 0 ? d / hw : 0, x, y));
    }
  }
}

// ─── arcs on a (possibly tilted) plane ──────────────────────────────────────

export interface ArcBand {
  /** centre point (continuous coordinates) */
  cx: number;
  cy: number;
  /** outer edge radius on the plane */
  radius: number;
  /** plane tilt: squash the circle vertically by sy, then rotate by rot (radians) */
  sy?: number;
  rot?: number;
  /** tail angle on the plane, and the signed sweep from tail to head (positive = clockwise on screen) */
  from: number;
  span: number;
  /** band thickness (inward from the outer edge) at v: 0 tail … 1 head */
  width: (v: number) => number;
  /** q: 0 outer edge … 1 inner edge, v: 0 tail … 1 head */
  paint: (q: number, v: number, x: number, y: number) => Packed | 0;
}

/** A crescent band along an arc with tapering thickness (slashes, sweeps). */
export function arcBand(buf: PixelTarget, o: ArcBand): void {
  const sy = o.sy ?? 1;
  const rot = o.rot ?? 0;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const absSpan = Math.abs(o.span);
  if (absSpan <= 0) return;
  const R = o.radius;
  const far = R * Math.max(1, sy); // an ellipse may be taller than wide
  const x0 = Math.floor(o.cx - far - 1);
  const x1 = Math.ceil(o.cx + far + 1);
  const y0 = Math.floor(o.cy - far - 1);
  const y1 = Math.ceil(o.cy + far + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - o.cx;
      const dy = y + 0.5 - o.cy;
      const lx = dx * cr + dy * sr;
      const ly = (-dx * sr + dy * cr) / sy;
      const r = Math.sqrt(lx * lx + ly * ly);
      if (r > R) continue;
      const a = Math.atan2(ly, lx);
      const rel = o.span >= 0 ? wrapAngle(a - o.from) : wrapAngle(o.from - a);
      if (rel > absSpan) continue;
      const v = rel / absSpan;
      const w = o.width(v);
      if (w < 0.35 || r < R - w) continue;
      buf.put(x, y, o.paint((R - r) / w, v, x, y));
    }
  }
}

// ─── stamps and stars ───────────────────────────────────────────────────────

/**
 * Stamp a small glyph. `rows` uses one character per pixel: '.' or ' ' = empty, any other
 * character is looked up in `colours` (missing → `colours['#']`). Top-left at (x, y).
 */
export function stamp(
  buf: PixelTarget,
  x: number,
  y: number,
  rows: readonly string[],
  colours: Readonly<Record<string, Packed>>,
  mirror = false,
): void {
  const ox = Math.floor(x);
  const oy = Math.floor(y);
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j];
    for (let i = 0; i < row.length; i++) {
      const ch = row[mirror ? row.length - 1 - i : i];
      if (ch === '.' || ch === ' ') continue;
      buf.put(ox + i, oy + j, colours[ch] ?? colours['#'] ?? 0);
    }
  }
}

/**
 * Four-way sparkle centred on pixel (x, y): white core, arms of `arm` pixels (inner 40 % `mid`,
 * the rest `tip`), plus diagonal pips for larger stars.
 */
export function sparkle(buf: PixelTarget, x: number, y: number, arm: number, core: Packed, mid: Packed, tip: Packed): void {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const n = Math.max(0, Math.round(arm));
  buf.put(cx, cy, core);
  const inner = Math.max(1, Math.ceil(n * 0.4));
  for (let k = 1; k <= n; k++) {
    const c = k <= inner ? mid : tip;
    buf.put(cx + k, cy, c);
    buf.put(cx - k, cy, c);
    buf.put(cx, cy + k, c);
    buf.put(cx, cy - k, c);
  }
  if (n >= 3) {
    buf.put(cx + 1, cy + 1, tip);
    buf.put(cx - 1, cy + 1, tip);
    buf.put(cx + 1, cy - 1, tip);
    buf.put(cx - 1, cy - 1, tip);
  }
  if (n >= 6) {
    buf.put(cx + 2, cy + 2, tip);
    buf.put(cx - 2, cy + 2, tip);
    buf.put(cx + 2, cy - 2, tip);
    buf.put(cx - 2, cy - 2, tip);
  }
}

/** Diamond (|dx| + |dy| <= r) centred on pixel (x, y). */
export function diamond(buf: PixelTarget, x: number, y: number, r: number, paint: Packed | ((d: number) => Packed)): void {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const n = Math.floor(r);
  for (let dy = -n; dy <= n; dy++) {
    for (let dx = -n; dx <= n; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > n) continue;
      buf.put(cx + dx, cy + dy, typeof paint === 'number' ? paint : paint(n > 0 ? d / n : 0));
    }
  }
}
