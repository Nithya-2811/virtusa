#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$(brew --prefix postgresql@18)/bin:$(brew --prefix node@24)/bin:$PATH"
db="$HOME/.telecome-pg18"
if [[ ! -f backend/.env || ! -f "$db/data/PG_VERSION" ]]; then
  echo "Run bash setup-mac.sh first."
  exit 1
fi
pg_ctl -D "$db/data" status >/dev/null || pg_ctl -D "$db/data" -l "$db/server.log" -w start
(cd backend && exec node --env-file=.env server.mjs) &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
(cd frontend && exec npm run dev)
