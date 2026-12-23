#!/usr/bin/env bash
# keep.sh <folder> <message> [file]: commit what changed and push it. Never a forced push.
set -euo pipefail
cd "$1"
git add -- "${3:-.}"
git diff --cached --quiet && exit 0
git commit -q -m "$2"
branch=$(git rev-parse --abbrev-ref HEAD)
for _ in 1 2 3; do
  git push -q origin "HEAD:$branch" && exit 0
  git pull -q --rebase origin "$branch" || true
done
exit 1
