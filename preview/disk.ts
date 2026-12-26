// The tools' pictures come from this repository's folder. Every command line tool and the tests import this first.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';
import { setPixelSource, type Pixels } from '../src/pixel/spriteCell';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const known = new Map<string, Pixels>();
setPixelSource((url) => {
  let p = known.get(url);
  if (!p) known.set(url, (p = decodePng(fs.readFileSync(path.join(REPO, url))) as Pixels));
  return p;
});
