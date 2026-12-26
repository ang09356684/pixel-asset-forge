#!/bin/zsh
# One time after cloning:  zsh setup.sh
# Makes .venv/ (Python packages), node_modules/ and vendor/agent-sprite-forge (the drawing core, MIT, fixed at the version all characters
# were checked with), lets git look for personal details before every commit, and remakes the in-between frames.
set -e
cd ${0:A:h}
CORE=https://github.com/0x0funky/agent-sprite-forge.git
VERSION=5375f7d   # 1.0.0
PYTHON=${PYTHON:-$(command -v python3.12 || command -v python3)}
( [[ -x .venv/bin/python ]] || "$PYTHON" -m venv .venv; .venv/bin/python -m pip install -q --disable-pip-version-check -r requirements.txt ) & A=$!
( [[ -d vendor/agent-sprite-forge/.git ]] || git clone -q --filter=blob:none --no-checkout $CORE vendor/agent-sprite-forge; git -C vendor/agent-sprite-forge -c advice.detachedHead=false checkout -q $VERSION ) & B=$!
( [[ -d node_modules ]] || npm ci --silent --no-audit --no-fund ) & C=$!
wait $A; wait $B; wait $C
git config core.hooksPath tools/hooks
zsh tools/check_env.sh && zsh tools/prepare.sh
