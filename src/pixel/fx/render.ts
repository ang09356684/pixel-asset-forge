import { PixelBuffer } from './buffer';
import type { FxDrawable } from './types';

/**
 * Draw every active instance into the buffer at clock time `nowMs`. Returns the instances that
 * are finished (nothing more to draw). Pure apart from writing into `buf`.
 */
export function renderFx(buf: PixelBuffer, instances: readonly FxDrawable[], nowMs: number): FxDrawable[] {
  buf.clear();
  const done: FxDrawable[] = [];
  for (const inst of instances) {
    if (inst.isDone(nowMs)) {
      done.push(inst);
      continue;
    }
    inst.draw(buf, nowMs);
  }
  return done;
}
