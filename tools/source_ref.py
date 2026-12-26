#!/usr/bin/env python3
"""The picture you start from -> art/refs/<slug>-rest-ref.png, the attachment of the design request. For any picture, player or enemy.

    .venv/bin/python -I tools/source_ref.py ranger                    # reads art/source/{player,enemy}/ranger/ (names: tools/old_art.py)
    .venv/bin/python -I tools/source_ref.py ranger my-drawing.png     # or this picture

Cut to the figure when the background is transparent, put on white with a margin, small pictures made larger without blur, very large ones
smaller. Nothing is redrawn: take away effects, text and other figures yourself first, what is on this picture comes back in the design.
A small game sprite with a white rim or bare skin that must become cloth: tools/old_player.py ref (it can do both).
"""
import argparse, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(ROOT / "tools"))
from old_art import NOT_HERE, OLD_ART


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug"); ap.add_argument("picture", nargs="?", type=Path); ap.add_argument("--force", action="store_true", help="write over an earlier one")
    o = ap.parse_args()
    src = o.picture or next((p for p in (OLD_ART / "player" / o.slug / "character/frame_01.png", OLD_ART / "enemy" / o.slug / "idle/frame_01.png") if p.is_file()), None)
    if src is None or not src.is_file():
        ap.error(f"{src} is not there" if src else NOT_HERE)
    out = ROOT / f"art/refs/{o.slug}-rest-ref.png"
    if out.exists() and not o.force:
        ap.error(f"{out.relative_to(ROOT)} exists already: --force writes over it")
    im = Image.open(src).convert("RGBA")
    im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
    times = max(1, 1200 // im.height)
    im = im.resize((im.width * times, im.height * times), Image.NEAREST)
    im.thumbnail((2000, 2000), Image.LANCZOS)
    sheet = Image.new("RGBA", (im.width + 80, im.height + 80), "white")
    sheet.alpha_composite(im, (40, 40))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out)
    print(f"{out.relative_to(ROOT)} {sheet.size}, {times} times as large" + ("" if im.getchannel("A").getextrema()[0] < 255 else "; no transparent background: the whole picture is kept"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
