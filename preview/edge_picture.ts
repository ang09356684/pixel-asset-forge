// Where an attack crosses the edge of the stage, enlarged three times: 32 ms before, at the moment that edges.ts names, 48 ms after.
// The red line is the edge; what lies outside it is dark, in the game it is not to be seen. Is a shape cut off (mend it) or do only loose chips fly on?
//   [STEPS=-32,0,48] [CY=<height on the stage>] npx vite-node preview/edge_picture.ts -- <outDir> <who>:<opponent>:<335|307>:<seed>:<ms>:<left|right|bottom> ...
// Writes <outDir>/<who>-<side>.png. CY keeps the cut-out at the same height, for a picture before and one after a change.
import fs from 'node:fs';
import path from 'node:path';
import './previews';
import { encodePng } from './png.mjs';
import { playerScene } from './player_scene';
import { OVERFLOW_TOP, STAGE_H, attackScene, blank, paste } from './stage_sim';
import { playerScaleFor } from '../src/pixel/layout';
import { PIXEL_PLAYERS } from '../src/pixel/registry';
const [out, ...jobs] = process.argv.slice(2).filter((a) => a !== '--');
fs.mkdirSync(out, { recursive: true });
const PAD = 26, K = 3, CW = 150, CH = 150, STEPS = (process.env.STEPS ?? '-32,0,48').split(',').map(Number);
for (const job of jobs) {
  const [who, other, w, seed, ms, side] = job.split(':');
  const W = Number(w);
  const a = PIXEL_PLAYERS[who]
    ? playerScene(who, other, { stageW: W, dpr: 1, scale: playerScaleFor(other as never), seed: Number(seed) })
    : attackScene(who, other, { stageW: W, dpr: 1, seed: Number(seed) });
  const k = a.frame.scale;
  const sheet = blank(STEPS.length * (CW * K + 6), CH * K, [60, 60, 70]);
  // centre of what crosses the edge at the worst moment
  const hits: number[][] = [];
  const screen = (x: number, y: number) => [a.frame.left + Math.floor(x) * k, a.frame.top + Math.floor(y) * k];
  const over = (x: number, y: number) => (side === 'left' ? x < k : side === 'right' ? x + k > W - k : y + k > STAGE_H - k);
  for (const f of a.fx) if (!f.isDone(a.impactMs + Number(ms))) f.draw({ put: (x, y, c) => { const p = screen(x, y); if (c && over(p[0], p[1])) hits.push(p); } }, a.impactMs + Number(ms));
  const mean = (i: number) => hits.reduce((s, h) => s + h[i], 0) / Math.max(1, hits.length);
  const cx = side === 'left' ? 40 : side === 'right' ? W - 40 : mean(0), cy = process.env.CY ? Number(process.env.CY) : side === 'bottom' ? STAGE_H - 40 : mean(1);
  STEPS.forEach((d, i) => {
    const t = a.impactMs + Number(ms) + d;
    const page = blank(W + 2 * PAD, STAGE_H + OVERFLOW_TOP + 2 * PAD, [8, 9, 14]);
    const r = a.render(t);
    paste(page, r, 0, 0, r.width, r.height, PAD, PAD, 1);
    const set = (x: number, y: number, c: number[]) => { if (x >= 0 && y >= 0 && x < page.width && y < page.height) page.data.set([...c, 255], (y * page.width + x) * 4); };
    for (const f of a.fx) if (!f.isDone(t)) f.draw({ put: (x, y, c) => {
      const [sx, sy] = screen(x, y);
      if (!c || (sx >= 0 && sx + k <= W && sy + k <= STAGE_H)) return;
      const rgb = [c & 255, (c >> 8) & 255, (c >> 16) & 255].map((v) => Math.round(v * 0.45));
      for (let j = 0; j < Math.ceil(k); j++) for (let q = 0; q < Math.ceil(k); q++) { const [X, Y] = [Math.round(sx) + q, Math.round(sy) + j]; if (X < 0 || X >= W || Y >= STAGE_H) set(X + PAD, Y + PAD + OVERFLOW_TOP, rgb); }
    } }, t);
    for (let y = 0; y < STAGE_H; y++) for (const x of [-1, W]) set(x + PAD, y + PAD + OVERFLOW_TOP, [255, 60, 60]);
    for (let x = -1; x <= W; x++) set(x + PAD, STAGE_H + PAD + OVERFLOW_TOP, [255, 60, 60]);
    const x0 = Math.max(0, Math.min(page.width - CW, Math.round(cx + PAD - CW / 2))), y0 = Math.max(0, Math.min(page.height - CH, Math.round(cy + PAD + OVERFLOW_TOP - CH / 2)));
    paste(sheet, page, x0, y0, CW, CH, i * (CW * K + 6), 0, K);
  });
  fs.writeFileSync(path.join(out, `${who}-${side}.png`), encodePng(sheet.width, sheet.height, sheet.data));
  console.log(who, side, hits.length, 'cells');
}
