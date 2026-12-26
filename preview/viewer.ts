// The page of `npm run view`: choose who fights whom and watch it, at any speed. It is also the shortest example of the effects in a browser:
// load the sheets, tell the effects where the pixels are (setPixelSource), and draw the picture of "now" on a canvas.
import names from '../game-ready/names.json';
import { ENEMY_TYPES } from '../src/enemyDefs';
import { PLAYER_TYPES } from '../src/playerDefs';
import { SCENES, sceneForEnemy, sceneImages } from '../src/backgrounds/index';
import { allPixelImageUrls } from '../src/pixel/manifest';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { setPixelSource, type Pixels } from '../src/pixel/spriteCell';
import { show, type Show, type ShowKind } from './battle';

const sheets = new Map<string, Pixels>();
setPixelSource((url) => sheets.get(url) ?? null);
async function load(url: string): Promise<void> {
  if (sheets.has(url)) return;
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  sheets.set(url, { width: c.width, height: c.height, data: new Uint8Array(data.buffer) });
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [kind, player, enemy, scene, speed] = ['kind', 'player', 'enemy', 'scene', 'speed'].map((id) => $<HTMLSelectElement>(id));
const canvas = $<HTMLCanvasElement>('stage');
const pen = canvas.getContext('2d')!;
const zh = (slug: string) => `${(names as unknown as Record<string, string[]>)[slug]?.[0] ?? slug}　${slug}`;
const fill = (s: HTMLSelectElement, rows: readonly (readonly [string, string])[]) => s.append(...rows.map(([v, t]) => new Option(t, v)));
fill(player, PLAYER_TYPES.map((p) => [p, zh(p)]));
fill(enemy, ENEMY_TYPES.map((e) => [e, zh(e)]));
fill(scene, [['', '牠的場景'], ...SCENES.map((s) => [s.slug, s.slug] as const)]);

let now: Show | null = null;
let clock = 0;
let turn = 0;
async function start(): Promise<void> {
  const mine = ++turn;
  const [p, e] = [player.value, enemy.value as (typeof ENEMY_TYPES)[number]];
  history.replaceState(null, '', `?${new URLSearchParams({ kind: kind.value, player: p, enemy: e, scene: scene.value, speed: speed.value })}`);
  const back = SCENES.find((s) => s.slug === scene.value) ?? sceneForEnemy(e);
  await Promise.all([...allPixelImageUrls(PIXEL_PLAYERS[p]), ...allPixelImageUrls(PIXEL_ENEMIES[e]), ...sceneImages(back)].map(load));
  if (mine !== turn) return;
  now = show(kind.value as ShowKind, p, e, { scene: back.slug });
  [canvas.width, canvas.height, clock] = [now.width, now.height, 0];
  $('times').textContent = `出手 ${Math.round(now.hitMs)} ms，打中 ${Math.round(now.impactMs)} ms，全長 ${Math.round(now.totalMs)} ms`;
}

let last = 0;
function frame(t: number): void {
  const pause = 500;
  if (now) {
    clock = (clock + (t - last) * Number(speed.value)) % (now.totalMs + pause);
    const pic = now.render(Math.min(clock, now.totalMs));
    pen.putImageData(new ImageData(new Uint8ClampedArray(pic.data), pic.width, pic.height), 0, 0);
    canvas.dataset.ms = String(Math.round(clock));
  }
  last = t;
  requestAnimationFrame(frame);
}

const asked = new URLSearchParams(location.search);
for (const s of [kind, player, enemy, scene, speed]) {
  const v = asked.get(s.id);
  if (v !== null && [...s.options].some((o) => o.value === v)) s.value = v;
  s.addEventListener('change', () => void start());
}
void start();
requestAnimationFrame(frame);
