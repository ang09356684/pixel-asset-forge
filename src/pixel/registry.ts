import { allPixelImageUrls, buildPixelCharacter, PixelCharacter, RawPixelManifest } from './manifest';

// 一個 glob 掃 game-ready/<side>/<slug>/manifest.json；
// 匯入新角色（tools/export_sprite.py）後自動被掃到，不用改這個檔。
const manifests = import.meta.glob<RawPixelManifest>('../../game-ready/*/*/manifest.json', {
  eager: true,
  import: 'default',
});
const images = import.meta.glob<string>('../../game-ready/*/*/*.png', {
  eager: true,
  import: 'default',
});

function load(side: 'player' | 'enemy'): Record<string, PixelCharacter> {
  const out: Record<string, PixelCharacter> = {};
  for (const [path, raw] of Object.entries(manifests)) {
    const m = path.match(/\/game-ready\/([^/]+)\/([^/]+)\/manifest\.json$/);
    if (!m || m[1] !== side) continue;
    const dir = `../../game-ready/${m[1]}/${m[2]}/`;
    out[m[2]] = buildPixelCharacter(raw, (file) => images[dir + file]);
  }
  return out;
}

/** 有素材的玩家角色（slug → 角色） */
export const PIXEL_PLAYERS: Record<string, PixelCharacter> = load('player');
/** 有素材的敵人（slug → 角色） */
export const PIXEL_ENEMIES: Record<string, PixelCharacter> = load('enemy');

/** 總表（PLAYER_STATS / ENEMY_STATS）上的每一個都要有素材：沒有就在載入時丟錯，寫清楚缺哪個檔、怎麼補 */
export function spriteOf(sprites: Record<string, PixelCharacter>, side: 'player' | 'enemy', slug: string): PixelCharacter {
  const sprite = sprites[slug];
  if (!sprite) {
    throw new Error(
      `${side} "${slug}" has no art: game-ready/${side}/${slug}/manifest.json is missing ` +
        `(import it first: tools/export_sprite.py --side ${side} --slug ${slug} ...)`,
    );
  }
  return sprite;
}

/** 每個角色的每一張圖（一次預先載入時用） */
export const ALL_PIXEL_IMAGE_URLS: string[] = [
  ...Object.values(PIXEL_PLAYERS),
  ...Object.values(PIXEL_ENEMIES),
].flatMap(allPixelImageUrls);
