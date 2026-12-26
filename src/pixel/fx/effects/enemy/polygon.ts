/** Filled polygons for the enemies' attack looks: whole pixels, decided at the pixel centre, no blending. */
import type { PixelTarget } from '../../buffer';
import type { Packed } from '../../color';
import type { Point } from '../../types';

/** Fill a simple polygon (points in continuous coordinates, any winding). paint gets the pixel. A sliver keeps its pixels: see `tooth`. */
export function polygon(target: PixelTarget, pts: readonly Point[], paint: (x: number, y: number) => Packed | 0): void {
  const [ys, xs] = [pts.map((p) => p.y), pts.map((p) => p.x)];
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [a, b] = [pts[i], pts[j]];
        if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
      const c = inside ? paint(x, y) : 0;
      if (c) target.put(x, y, c);
    }
  }
}

/** A triangle from the base a–b to a point: paint(u), 0 at the base … 1 at the point. The point is always drawn. */
export function tooth(target: PixelTarget, a: Point, b: Point, tip: Point, paint: (u: number) => Packed): void {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const [vx, vy] = [tip.x - m.x, tip.y - m.y];
  const len2 = vx * vx + vy * vy || 1;
  const n = Math.ceil(Math.sqrt(len2));
  for (let i = 0; i <= n; i++) target.put(m.x + (vx * i) / n, m.y + (vy * i) / n, paint(i / n));
  polygon(target, [a, b, tip], (x, y) => paint(Math.max(0, Math.min(1, ((x + 0.5 - m.x) * vx + (y + 0.5 - m.y) * vy) / len2))));
}
