#!/bin/zsh
# Is everything here that is needed to make a character? Run it first in a new session:  zsh tools/check_env.sh
# One line per thing: ok, or what is missing and what cannot be done without it. Exit code 1 if something needed is missing.
F=${0:A:h:h}; PY=$F/.venv/bin/python; SK=${FORGE_SKILLS:-$F/vendor/agent-sprite-forge/skills}; BAD=0; export PYTHONDONTWRITEBYTECODE=1
need() { if eval "$2" >/dev/null 2>&1; then echo "ok       $1"; else echo "MISSING  $1: $3"; BAD=1; fi }
want() { if eval "$2" >/dev/null 2>&1; then echo "ok       $1"; else echo "missing  $1: $3"; fi }
need "Python with numpy, scipy, Pillow" "$PY -c 'import numpy, scipy, PIL'" "no drawing tool runs; run zsh setup.sh"
need "agent-sprite-forge" "test -f $SK/generate2dsprite/scripts/pixel_look.py -a -f $SK/video2dsprite/scripts/pixel_motion.py" "pictures cannot be read into cells; run zsh setup.sh"
need "character.py" "$PY $F/tools/character.py check goblin" "the main tool does not start"
need "node 22.18 or newer" "node -e 'const [a,b]=process.versions.node.split(\".\").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)'" "no viewer, no tests, no stage pictures"
need "node packages" "test -d $F/node_modules/vite" "no viewer and no tests; run npm ci"
want "ffmpeg" "command -v ffmpeg" "walk videos cannot be cut into frames (only needed for enemies that walk)"
want "Google Chrome" "test -d '/Applications/Google Chrome.app' || command -v google-chrome" "Flow needs a browser; without one no new pictures"
(( BAD )) && { echo "something needed is missing"; exit 1 }; echo "ready"
