// The frames of one blow for tools/film.py: raw RGBA, 30 a second, and a line of JSON for each film.
//   npx vite-node preview/film.ts -- <outDir> <kind>:<player>:<enemy>[:<name>] ...        kind = attack | defeat | enemy (battle.ts)
import fs from 'node:fs';
import path from 'node:path';
import './disk';
import { readStandins } from './previews';
import { show, type ShowKind } from './battle';

const [out, ...jobs] = process.argv.slice(2).filter((a) => a !== '--');
if (!out || !jobs.length) throw new Error('usage: film.ts -- <outDir> <kind>:<player>:<enemy>[:<name>] ...');
readStandins(process.env.STANDIN);
fs.mkdirSync(out, { recursive: true });
for (const job of jobs) {
  const [kind, player, enemy, name = `${player}-${enemy}-${kind}`] = job.split(':');
  const s = show(kind as ShowKind, player, enemy);
  const file = path.join(out, `${name}.rgba`);
  const fd = fs.openSync(file, 'w');
  let frames = 0;
  for (let ms = 0; ms < s.totalMs; ms = (++frames * 1000) / 30) fs.writeSync(fd, s.render(ms).data);
  fs.closeSync(fd);
  console.log(JSON.stringify({ name, file, width: s.width, height: s.height, frames, hitMs: Math.round(s.hitMs), impactMs: Math.round(s.impactMs), totalMs: Math.round(s.totalMs) }));
}
