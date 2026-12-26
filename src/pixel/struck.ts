/**
 * Whoever is hit, as an effect that goes around him needs him (`onBody` in playerAttackFx.ts): where his body is, not where the weapon lands.
 * The middle of the drawing's cell is no use: a long weapon, a tail or a wing to one side moves it (goblin 11 px, ogre 12 px).
 */
import type { FxLayerFrame, Struck } from './fx/index';
import type { CellImage } from './fx/body';
import type { PixelAction, PixelCharacter } from './manifest';
import { readSpriteCell } from './spriteCell';

const middles = new WeakMap<PixelAction, number>();
/** the mean column of what is drawn in the first idle drawing, cells from the feet anchor, as drawn; the drawing cannot be read yet → the middle of the cell */
function bodyMiddle(idle: PixelAction, read: typeof readSpriteCell): number {
  const known = middles.get(idle);
  if (known !== undefined) return known;
  const cell: CellImage | null = read(idle, 0, false);
  if (!cell) return idle.cell[0] / 2 - idle.anchor[0];
  let [n, sum] = [0, 0];
  cell.data.forEach((c, i) => {
    if (!c) return;
    n++;
    sum += (i % cell.width) + 0.5;
  });
  const middle = (n ? sum / n : idle.cell[0] / 2) - idle.anchor[0];
  middles.set(idle, middle);
  return middle;
}

/** footX: where his feet are now (stage CSS px); edge: the side of the stage behind him; frame: the attacker's effect layer. `read`: tools without a browser read the drawings themselves */
export function struckAt(sprite: PixelCharacter, o: { footX: number; scale: number; flip: boolean; edge: number; frame: FxLayerFrame }, read: typeof readSpriteCell = readSpriteCell): Struck {
  const { footX, scale, flip, edge, frame } = o;
  return {
    x: (footX + (flip ? -1 : 1) * bodyMiddle(sprite.actions.idle, read) * scale - frame.left) / frame.scale,
    tall: (sprite.bodyHeightRows * scale) / frame.scale,
    cell: scale / frame.scale,
    edge: (edge - frame.left) / frame.scale,
    top: -frame.top / frame.scale,
  };
}
