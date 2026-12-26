"""Where the pictures you start from are: art/source/, not in git (they may belong to somebody else).

  art/source/player/<slug>/character/frame_01.png     the figure standing, transparent or on a plain background; more drawings as frame_02 ...
  art/source/enemy/<slug>/idle/frame_01.png

Every script takes OLD_ART from this file. FORGE_OLD_ART=<folder> reads another folder with the same layout. A character without a picture
does not need it: references/02b-no-old-picture.md.
"""
import os
from pathlib import Path

OLD_ART = Path(os.environ.get("FORGE_OLD_ART") or Path(__file__).resolve().parent.parent / "art/source")
NOT_HERE = f"there are no pictures to start from in {OLD_ART}: see the top of tools/old_art.py for the names (or a character without a picture: references/02b-no-old-picture.md)"
