#!/bin/zsh
# After cloning: makes the in-between frames (frames/, not in git) of every finished character from its pose sprites, so that a
# single action can be changed and exported again. Well under a minute; finished sets are kept, nothing in git changes.
#   zsh tools/prepare.sh              all characters
#   zsh tools/prepare.sh ninja boar   only these
cd ${0:A:h:h}; export PYTHONDONTWRITEBYTECODE=1 PREPARE_LOG=$(mktemp -d)
L=$PREPARE_LOG; W=("$@"); (( $# )) || W=(specs/*.json(:t:r))
print -l $W | xargs -P 8 -n 1 sh -c '.venv/bin/python tools/character.py build "$1" idle hurt attack > "$PREPARE_LOG/$1.txt" 2>&1 && touch "$PREPARE_LOG/$1.done"' _
READY=(); VIDEO=(); BAD=()
for s in $W; do
  if [[ -f $L/$s.done ]]; then READY+=$s
  elif tail -5 $L/$s.txt 2>/dev/null | grep -q 'clips/'; then VIDEO+=$s
  else BAD+=$s; fi
done
echo "ready to change: $#READY of $#W"
(( $#VIDEO )) && echo "finished only (their drawings come from a video that is not in git): $VIDEO"
(( $#BAD )) && { echo "FAILED: $BAD (see $L)"; exit 1 }
rm -r $L
