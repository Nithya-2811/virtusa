#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ "$(uname -s)" == Darwin ]] || { echo "This script is for macOS."; exit 1; }
export PATH="$(brew --prefix postgresql@18)/bin:$(brew --prefix node@24)/bin:$(brew --prefix openssl@3)/bin:$PATH"
db="$HOME/.telecome-pg18"
port=55432
if [[ ! -d "$db" ]]; then
  [[ ! -e backend/.env && ! -e backend/postgres-ca.pem ]] || { echo "Existing backend settings found. Use a fresh clone."; exit 1; }
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null; then echo "Port $port is busy."; exit 1; fi
  [[ "$(id -un)" != telecome ]] || { echo "The macOS username matches the app role. Use manual setup."; exit 1; }
  umask 077
  mkdir "$db"
  initdb -D "$db/data" -E UTF8 --locale=C --auth-local=peer --auth-host=scram-sha-256
  openssl req -x509 -newkey rsa:3072 -nodes -days 1825 -subj /CN=localhost \
    -addext 'subjectAltName=IP:127.0.0.1,DNS:localhost' \
    -keyout "$db/data/server.key" -out "$db/data/server.crt"
  chmod 600 "$db/data/server.key"
  cat >> "$db/data/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = $port
unix_socket_directories = '$db'
ssl = on
EOF
  printf '%s\n' 'local all all peer' 'hostssl all telecome 127.0.0.1/32 scram-sha-256' > "$db/data/pg_hba.conf"
  pw="$(openssl rand -hex 32)"
  printf 'DB_USER=telecome\nDB_PASSWORD=%s\nDB_PORT=%s\n' "$pw" "$port" > backend/.env
  cp "$db/data/server.crt" backend/postgres-ca.pem
  pg_ctl -D "$db/data" -l "$db/server.log" -w start
  psql -X -v ON_ERROR_STOP=1 -h "$db" -p "$port" -U "$(id -un)" -d postgres <<EOF
CREATE ROLE telecome LOGIN PASSWORD '$pw';
CREATE DATABASE telecome_auth OWNER telecome;
CREATE DATABASE telecome_auth_test OWNER telecome;
EOF
  unset pw
elif [[ -f backend/.env && -f backend/postgres-ca.pem && -f "$db/data/PG_VERSION" ]]; then
  cmp -s backend/postgres-ca.pem "$db/data/server.crt" || { echo "Certificate belongs to another server."; exit 1; }
  pg_ctl -D "$db/data" status >/dev/null || pg_ctl -D "$db/data" -l "$db/server.log" -w start
else
  echo "Existing cluster or incomplete configuration. No files overwritten."
  exit 1
fi
(cd backend && npm ci && npm run seed && npm test) || exit 1
(cd frontend && npm ci)
echo "Ready. Run bash dev-mac.sh to start the app."
