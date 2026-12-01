#!/usr/bin/env bash
# Idempotent server bootstrap for HabitPaw backend on Ubuntu 22.04.
# Copied to and executed on the target server by deploy/deploy.sh --bootstrap.
set -euo pipefail

# Non-interactive SSH shells do not load nvm automatically.
if [[ -d "/home/ubuntu/.nvm/versions/node/v22.22.3/bin" ]]; then
  export PATH="/home/ubuntu/.nvm/versions/node/v22.22.3/bin:$PATH"
fi
if ! command -v node >/dev/null 2>&1 && [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  set +u
  # shellcheck source=/dev/null
  source "${HOME}/.nvm/nvm.sh"
  set -u
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REMOTE_DIR="${HABITPAW_REMOTE_DIR:-/home/ubuntu/HabitPaw/backend}"
ENV_FILE="${REMOTE_DIR}/.env"
CADDY_SITE_SRC="${1:-${CADDY_SITE_SRC:-${SCRIPT_DIR}/caddy/habitpaw.caddy}}"
if [[ ! -f "$CADDY_SITE_SRC" && -f "${SCRIPT_DIR}/habitpaw.caddy" ]]; then
  CADDY_SITE_SRC="${SCRIPT_DIR}/habitpaw.caddy"
fi

# a) Preflight checks
if [[ "$(id -un)" != "ubuntu" ]]; then
  echo "ERROR: server-bootstrap.sh must run as user 'ubuntu' (current: $(id -un))" >&2
  exit 1
fi

if ! sudo -n true 2>/dev/null; then
  echo "ERROR: passwordless sudo (sudo -n) is required" >&2
  exit 1
fi

for cmd in psql caddy pm2 node npm openssl; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: required command not found in PATH: $cmd" >&2
    exit 1
  fi
done

if [[ ! -f "$CADDY_SITE_SRC" ]]; then
  echo "ERROR: Caddy site file not found: $CADDY_SITE_SRC" >&2
  exit 1
fi

# b) Create PostgreSQL role and database if missing
echo "==> Ensuring PostgreSQL role 'habitpaw' and database 'habitpaw'"
sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE ROLE habitpaw WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE'
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'habitpaw')\gexec

SELECT 'CREATE DATABASE habitpaw OWNER habitpaw'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'habitpaw')\gexec
SQL

# c) Create application directory
echo "==> Ensuring application directory: $REMOTE_DIR"
mkdir -p "$REMOTE_DIR"

# d) Create or update .env without printing secret values
if [[ ! -f "$ENV_FILE" ]]; then
  echo "==> Creating $ENV_FILE"
  db_pass="$(openssl rand -hex 24)"
  jwt_secret="$(openssl rand -base64 48 | tr -d '\r\n')"

  # Pass password as a psql variable via stdin so it never appears in argv.
  printf "\\set db_pass '%s'\nALTER ROLE habitpaw WITH PASSWORD :'db_pass';\n" "$db_pass" \
    | sudo -u postgres psql -v ON_ERROR_STOP=1 >/dev/null

  (
    umask 077
    cat > "$ENV_FILE" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=3002
DATABASE_URL=postgresql://habitpaw:${db_pass}@127.0.0.1:5432/habitpaw?schema=public&connection_limit=5
JWT_SECRET=${jwt_secret}
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL_DAYS=30
AUTH_THROTTLE_LIMIT=10
AUTH_THROTTLE_TTL_MS=60000
AI_THROTTLE_LIMIT=5
AI_THROTTLE_TTL_MS=3600000
LLM_TIMEOUT_MS=35000
LLM_ALLOW_PRIVATE_BASE_URL=false
SWAGGER_ENABLED=false
PERF_LOG=false
EOF
  )
  chmod 600 "$ENV_FILE"
  unset db_pass jwt_secret
  echo "   Written keys: NODE_ENV HOST PORT DATABASE_URL JWT_SECRET JWT_ACCESS_TTL JWT_REFRESH_TTL_DAYS AUTH_THROTTLE_LIMIT AUTH_THROTTLE_TTL_MS AI_THROTTLE_LIMIT AI_THROTTLE_TTL_MS LLM_TIMEOUT_MS LLM_ALLOW_PRIVATE_BASE_URL SWAGGER_ENABLED PERF_LOG"
else
  echo "==> Checking existing $ENV_FILE (appending missing non-secret keys only)"
  chmod 600 "$ENV_FILE"

  for secret_key in DATABASE_URL JWT_SECRET; do
    if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?${secret_key}=" "$ENV_FILE"; then
      echo "WARNING: $secret_key is missing in existing $ENV_FILE (not regenerated)" >&2
    fi
  done

  defaults=(
    "NODE_ENV=production"
    "HOST=127.0.0.1"
    "PORT=3002"
    "JWT_ACCESS_TTL=15m"
    "JWT_REFRESH_TTL_DAYS=30"
    "AUTH_THROTTLE_LIMIT=10"
    "AUTH_THROTTLE_TTL_MS=60000"
    "AI_THROTTLE_LIMIT=5"
    "AI_THROTTLE_TTL_MS=3600000"
    "LLM_TIMEOUT_MS=35000"
    "LLM_ALLOW_PRIVATE_BASE_URL=false"
    "SWAGGER_ENABLED=false"
    "PERF_LOG=false"
  )

  added_keys=()
  for entry in "${defaults[@]}"; do
    key="${entry%%=*}"
    if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ENV_FILE"; then
      if [[ -s "$ENV_FILE" ]] && [[ -n "$(tail -c1 "$ENV_FILE")" ]]; then
        printf '\n' >> "$ENV_FILE"
      fi
      printf '%s\n' "$entry" >> "$ENV_FILE"
      added_keys+=("$key")
    fi
  done

  if (( ${#added_keys[@]} > 0 )); then
    echo "   Appended keys: ${added_keys[*]}"
  else
    echo "   All default keys already present"
  fi
fi

# e) Configure Caddy site and import line with validation & rollback
echo "==> Configuring Caddy site"
CADDYFILE="/etc/caddy/Caddyfile"
SITES_DIR="/etc/caddy/sites"
SITE_DEST="${SITES_DIR}/habitpaw.caddy"
IMPORT_LINE="import /etc/caddy/sites/*.caddy"

sudo install -d -m 755 "$SITES_DIR"

had_site_file=false
site_backup=""
if sudo test -e "$SITE_DEST"; then
  had_site_file=true
  site_backup="/tmp/habitpaw.caddy.bak.$(date +%Y%m%d%H%M%S).$$"
  sudo cp -p "$SITE_DEST" "$site_backup"
fi

cleanup_caddy_backups() {
  if [[ -n "$site_backup" ]]; then
    sudo rm -f "$site_backup"
  fi
}
trap cleanup_caddy_backups EXIT

sudo install -m 644 "$CADDY_SITE_SRC" "$SITE_DEST"

caddyfile_backup=""
if ! sudo grep -Eq '^[[:space:]]*import[[:space:]]+/etc/caddy/sites/\*\.caddy([[:space:]]*#.*)?$' "$CADDYFILE"; then
  caddyfile_backup="${CADDYFILE}.bak.$(date +%Y%m%d%H%M%S)"
  sudo cp -p "$CADDYFILE" "$caddyfile_backup"
  if sudo test -s "$CADDYFILE" && [[ -n "$(sudo tail -c1 "$CADDYFILE")" ]]; then
    printf '\n' | sudo tee -a "$CADDYFILE" >/dev/null
  fi
  printf '\n# Additional site configurations (e.g. HabitPaw)\n%s\n' "$IMPORT_LINE" \
    | sudo tee -a "$CADDYFILE" >/dev/null
  echo "   Added '$IMPORT_LINE' to $CADDYFILE (backup: $caddyfile_backup)"
else
  echo "   $CADDYFILE already contains '$IMPORT_LINE'"
fi

if ! sudo caddy validate --config "$CADDYFILE" --adapter caddyfile; then
  echo "ERROR: caddy validate failed; restoring previous Caddy configuration" >&2
  if [[ -n "$caddyfile_backup" ]]; then
    sudo mv -f "$caddyfile_backup" "$CADDYFILE"
  fi
  if [[ "$had_site_file" == "false" ]]; then
    sudo rm -f "$SITE_DEST"
  elif [[ -n "$site_backup" ]]; then
    sudo install -m 644 "$site_backup" "$SITE_DEST"
  fi
  exit 1
fi

sudo systemctl reload caddy
echo "==> Server bootstrap completed."
