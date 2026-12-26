#!/bin/zsh
# Nothing personal goes into this repository: no names, e-mail addresses, home folder paths, account or project links, passwords, keys,
# and no record of which account was used, when, or what it had left.
#   zsh tools/check_private.sh             the files as they are staged (setup.sh makes git run it before every commit)
#   zsh tools/check_private.sh --history   every commit there is (run it before a push)
# It also stops a commit under any address but a GitHub noreply one.
# Your own words (your name, your company) are personal themselves, so they stay outside: one extended regular expression per line, # for
# comments, in a file this copy knows by   git config forge.privateWords <file>   (git keeps that in .git/config, which is never pushed).
# Exit code: 0 nothing found, 1 found, 2 the file with your own words is named but not there.
cd "$(git rev-parse --show-toplevel)" || exit 2
SELF=(":!tools/check_private.sh" ":!package-lock.json")
P=(
  '/(Users|home)/[A-Za-z][A-Za-z0-9_-]*/'
  '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'
  '/u/[0-9]+/' 'labs\.google/[^ ]*project/' 'authuser='
  'AKIA[0-9A-Z]{16}' 'gh[pousr]_[A-Za-z0-9]{20,}' 'github_pat_[A-Za-z0-9_]{20,}' 'sk-[A-Za-z0-9_-]{20,}' 'AIza[0-9A-Za-z_-]{30,}' 'xox[baprs]-' 'BEGIN [A-Z ]*PRIVATE KEY'
  '(password|passwd|secret|api[_-]?key|access[_-]?token|密碼)["'"'"']?[ ]*[:=：][ ]*["'"'"']?[A-Za-z0-9_/+.-]{6,}'
  '"(account|email|credits|balance)"[ ]*:' '(個人|備用|公司|工作)帳號' '餘額[^，。]{0,6}[0-9]'
)
PATTERNS=${(j:|:)P}; MISSING=0
LIST=$(git config forge.privateWords)
if [[ -n $LIST ]]; then
  if [[ -f ${~LIST} ]]; then PATTERNS="$PATTERNS|$(grep -vE '^(#|$)' ${~LIST} | paste -sd '|' -)"; else echo "forge.privateWords names a file that is not there"; MISSING=2; fi
fi
# taken out of a line before it is judged: GitHub's noreply addresses, and numpy's  a@np.array(b)
OK='[A-Za-z0-9._%+-]*@users\.noreply\.github\.com|noreply@[a-z.]+|@np\.[a-z]+'
OWN='@users\.noreply\.github\.com$'
for WHO in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
  git var $WHO | sed -E 's/.*<(.*)>.*/\1/' | grep -qE "$OWN" || { echo "$WHO is not a GitHub noreply address: git config user.email <id>+<name>@users.noreply.github.com"; exit 1; }
done
FOUND=0
HITS=$(git grep --cached -nIiE -e "$PATTERNS" -- . $SELF | sed -E "s#$OK##g" | grep -iE "$PATTERNS")
[[ -n $HITS ]] && { echo "$HITS" | cut -c1-200; FOUND=1; }
PICS=$(git grep --cached -laE '/(Users|home)/[A-Za-z][A-Za-z0-9_-]*/' -- '*.png' '*.webp' '*.jpg')
[[ -n $PICS ]] && { echo "a home folder inside these pictures:"; echo "$PICS"; FOUND=1; }
if [[ $1 == --history ]]; then
  LINES=$(git log -p --no-color --format= HEAD -- . $SELF | grep -E '^[+-]' | sed -E "s#$OK##g" | grep -icE "$PATTERNS" | tr -d ' ')
  WORDS=$(git log --format=%B HEAD | sed -E "s#$OK##g" | grep -icE "$PATTERNS")
  WHO=$(git log --format='%ae%n%ce' HEAD | grep -vcE "$OWN|^noreply@github\.com$")
  echo "whole history: $LINES such lines in files, $WORDS in messages, $WHO addresses that are not noreply ones"
  (( LINES + WORDS + WHO )) && FOUND=1
fi
(( FOUND )) && { echo "personal details found: take them out"; exit 1; }
echo "no personal details"; exit $MISSING
