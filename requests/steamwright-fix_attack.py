#!/usr/bin/env python3
"""steamwright raise/aim/fire -> sprites/steamwright-<pose>/. No request.

    $PY -I requests/steamwright-fix_attack.py [folder instead of sprites]     (from the workspace)

raise, aim  Flow's read pictures as they are (head and legs are the master's cells; the cannon is as long and thick as the master's).
fire        the aim, muzzle 1 cell up, everything above the hips 2 cells back and the thighs 1; the feet stay. Gear and steam are the effect's.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
from pose_copy import PAD, moved, read, write

T = "requests/steamwright-fix_attack.py"; OUT = sys.argv[1] if len(sys.argv) > 1 else "sprites"
raise_, rat = read("steamwright", "raise"); aim, aat = read("steamwright", "aim")
assert aat[0] == 0 and aat[1] == 0
up = aim.copy(); up[31:45, 43:] = aim[32:46, 43:]                # the muzzle jumps 1 cell
fire = moved(up, lambda x, y: -2 if y < 50 else -1 if y < 60 else 0)
write(T, OUT, "steamwright", "raise", raise_, rat, "read picture")
write(T, OUT, "steamwright", "aim", aim, aat, "read picture")
write(T, OUT, "steamwright", "fire", fire, [aat[0] + PAD, aat[1]], "the aim, muzzle 1 up, upper body back")
