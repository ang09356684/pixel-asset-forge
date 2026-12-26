"""shadowmancer: his body three rows taller, his feathers three rows shorter; the height of 83 rows stays.

Flow's master has 19 rows of feathers and hat above the hair, so his face stood 3 to 15 rows lower than everybody else's (51 rows above the ground;
the next lowest, ninja, 54). The blows of 12 enemies then hid up to 41 % of it (12 % is the limit, face_cover*.test.ts of the game). Three rows of the
robe and the boots are there twice, three of the feathers are gone; no cell is painted. All three rows lie outside of what the arms do in cast and
release, so the same step serves the read poses. Used by shadowmancer-fix_master.py and shadowmancer-fix_attack.py.
"""
GONE = (3, 6, 12)
TWICE = (67, 73, 78)


def taller(a):
    assert a.shape[0] == 83, a.shape
    return a[[r for y in range(83) if y not in GONE for r in ([y, y] if y in TWICE else [y])]]
