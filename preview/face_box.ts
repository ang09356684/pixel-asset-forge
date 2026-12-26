// Where the face of a player is, found in her or his own idle drawing, so that a new player is covered without a table.
// The faces of the roster are one light peach: the largest patch of it in the upper part of the figure is the face.
import { atlas } from './stage_sim';
import type { PixelCharacter } from '../src/pixel/manifest';
import type { FaceBox } from './previews';

// r - g up to 45: the astronomer's skin is fed3a9 (43); with 42 his face was not found
const isSkin = (r: number, g: number, b: number) => r >= 235 && r - g >= 15 && r - g <= 45 && g - b >= 12 && g - b <= 50 && b >= 155;

/** A face of a figure this tall: fewer cells or a box outside these sizes means the colour rule found something else. */
const FEWEST = 15;
const SIZE = [5, 13] as const;

/** x0, y0, x1, y1 in the cells of the first idle drawing. Throws when what it finds cannot be a face: never a silent guess. */
export function faceOf(player: PixelCharacter): FaceBox {
  const a = player.actions.idle;
  const sheet = atlas(a.url);
  const [w] = a.cell;
  const top = Math.max(0, Math.round(a.anchor[1] - player.bodyHeightRows));
  const left = new Set<number>();
  for (let y = top; y < top + player.bodyHeightRows * 0.4; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * sheet.width + x) * 4;
      if (sheet.data[i + 3] && isSkin(sheet.data[i], sheet.data[i + 1], sheet.data[i + 2])) left.add(y * w + x);
    }
  }
  let best: { box: [number, number, number, number]; cells: number } = { box: [0, 0, 0, 0], cells: 0 };
  while (left.size) {
    const todo = [left.values().next().value as number];
    left.delete(todo[0]);
    const box: [number, number, number, number] = [Infinity, Infinity, 0, 0];
    let cells = 0;
    while (todo.length) {
      const v = todo.pop()!;
      const [x, y] = [v % w, Math.floor(v / w)];
      [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + 1), Math.max(box[3], y + 1)];
      cells++;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < w && left.delete(v + dy * w + dx)) todo.push(v + dy * w + dx);
      }
    }
    if (cells > best.cells) best = { box, cells };
  }
  const [x0, y0, x1, y1] = best.box;
  if (best.cells < FEWEST || [x1 - x0, y1 - y0].some((n) => n < SIZE[0] || n > SIZE[1])) {
    throw new Error(`${player.slug}: no face found in the idle drawing (${best.cells} skin cells, ${x1 - x0}×${y1 - y0}): add her or his box to OWN_BOX in face_measure.ts`);
  }
  // the two rows of eyes and brows belong to the face too: under a fringe the patch starts below them
  return [x0, y0 - 2, x1, y1];
}
