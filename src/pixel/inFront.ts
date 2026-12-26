/**
 * Players who strike in front of the enemy (`inFront` in playerAttackFx.ts). From back to front: enemy and its defeat, the player who strikes,
 * effects and arrows. Everybody else stands behind the enemy. bodiesTouch says when the change of places would be seen.
 */
import type { PixelAction } from './manifest';
import { readSpriteCell } from './spriteCell';

/** 一個站在舞台上的人：正在播的動作、一格幾 CSS px、腳底的 x */
export interface Standing {
  action: PixelAction;
  scale: number;
  footX: number;
  flip: boolean;
}

/** 腳底往上每一列（一列一格），畫得最右（side 1）或最左（side −1）的邊離腳底幾格；那一列沒有東西是 undefined */
type Rim = readonly (number | undefined)[];
const rims = new WeakMap<PixelAction, Rim>();

function rimOf({ action, flip }: Standing, side: 1 | -1, read: typeof readSpriteCell): Rim | null {
  const known = rims.get(action);
  if (known) return known;
  const foot = flip ? action.cell[0] - action.anchor[0] : action.anchor[0];
  const rim: (number | undefined)[] = [];
  for (let f = 0; f < action.frames; f++) {
    const cell = read(action, f, flip);
    if (!cell) return null;
    cell.data.forEach((c, i) => {
      const row = action.anchor[1] - 1 - Math.floor(i / cell.width);
      if (!c || row < 0) return;
      const x = (i % cell.width) + (side > 0 ? 1 : 0) - foot;
      const at = rim[row];
      if (at === undefined || (x - at) * side > 0) rim[row] = x;
    });
  }
  rims.set(action, rim);
  return rim;
}

/** 玩家（左）和敵人（右）畫出來的身體有沒有疊到：動作的每一張都算，一列一列比。圖還讀不到就當作沒有 */
export function bodiesTouch(player: Standing, enemy: Standing, read: typeof readSpriteCell = readSpriteCell): boolean {
  const [p, e] = [rimOf(player, 1, read), rimOf(enemy, -1, read)];
  if (!p || !e) return false;
  for (let up = 0.5; up < Math.min(p.length * player.scale, e.length * enemy.scale); up++) {
    const [right, left] = [p[Math.floor(up / player.scale)], e[Math.floor(up / enemy.scale)]];
    if (right !== undefined && left !== undefined && player.footX + right * player.scale > enemy.footX + left * enemy.scale) return true;
  }
  return false;
}
