#!/bin/sh
# Prepares a git worktree for an agent: shares installed packages and builds everything once.
set -e
MAIN=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
[ -e node_modules ] || ln -s "$MAIN/node_modules" node_modules
mkdir -p .work
npm run -s build > .work/setup.log 2>&1 && echo "ready: $(pwd)" || { tail -20 .work/setup.log; exit 1; }
