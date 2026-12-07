#!/usr/bin/env bash
# Idempotent server bootstrap for HabitPaw on Ubuntu 22.04.
# Copied to and executed on the target server by deploy/deploy.sh --bootstrap.
set -euo pipefail

# Non-interactive SSH shells do not load nvm automatically.
if [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  set +u
  # shellcheck source=/dev/null
  source "${HOME}/.nvm/nvm.sh"
  nvm use default >/dev/null 2>&1 || true
  set -u
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REMOTE_DIR="${HABITPAW_REMOTE_DIR:-/home/ubuntu/HabitPaw/backend}"
WEB_DIR="${HABITPAW_WEB_DIR:-/var/www/habitpaw}"
BACKUP_DIR="${HABITPAW_BACKUP_DIR:-/home/ubuntu/HabitPaw/backups}"
HABITPAW_DOMAINS="${HABITPAW_DOMAINS:-92-5-114-10.sslip.io}"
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

for cmd in psql caddy pm2 node npm openssl gzip; do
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

# c) Create application, static web, and backup directories
echo "==> Ensuring application directory: $REMOTE_DIR"
mkdir -p "$REMOTE_DIR"

echo "==> Ensuring static web directory: $WEB_DIR (+ downloads/)"
sudo install -d -m 755 -o ubuntu -g ubuntu "$WEB_DIR" "${WEB_DIR}/downloads"

echo "==> Ensuring backup directory: $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if id -u caddy >/dev/null 2>&1; then
  sudo install -d -m 755 -o caddy -g caddy /var/log/caddy
else
  sudo install -d -m 755 /var/log/caddy
fi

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

# e) Render and configure Caddy site and import line with validation & rollback
echo "==> Configuring Caddy site for domains: $HABITPAW_DOMAINS"
read -r -a domains_arr <<< "$HABITPAW_DOMAINS"
primary_domains=()
www_domains=()
for domain in "${domains_arr[@]}"; do
  [[ -z "$domain" ]] && continue
  if [[ "$domain" == www.* ]]; then
    www_domains+=("$domain")
  else
    primary_domains+=("$domain")
  fi
done

if (( ${#primary_domains[@]} == 0 )) && (( ${#www_domains[@]} > 0 )); then
  primary_domains=("${www_domains[@]}")
  www_domains=()
fi

if (( ${#primary_domains[@]} == 0 )); then
  echo "ERROR: HABITPAW_DOMAINS yielded no valid domains" >&2
  exit 1
fi

primary_domains_str="${primary_domains[0]}"
for (( i = 1; i < ${#primary_domains[@]}; i++ )); do
  primary_domains_str+=", ${primary_domains[$i]}"
done

www_redirect_block=""
for w in "${www_domains[@]}"; do
  stripped="${w#www.}"
  target="${primary_domains[0]}"
  for p in "${primary_domains[@]}"; do
    if [[ "$p" == "$stripped" ]]; then
      target="$p"
      break
    fi
  done
  www_redirect_block+="${w} {"$'\n'
  www_redirect_block+=$'\t'"redir https://${target}{uri} permanent"$'\n'
  www_redirect_block+="}"$'\n'
done

CADDYFILE="/etc/caddy/Caddyfile"
SITES_DIR="/etc/caddy/sites"
SITE_DEST="${SITES_DIR}/habitpaw.caddy"
CADDY_ACCESS_LOG="/var/log/caddy/habitpaw-access.log"
IMPORT_LINE="import /etc/caddy/sites/*.caddy"

ensure_caddy_access_log() {
  if id -u caddy >/dev/null 2>&1; then
    if ! sudo test -e "$CADDY_ACCESS_LOG"; then
      sudo install -m 640 -o caddy -g caddy /dev/null "$CADDY_ACCESS_LOG"
    else
      sudo chown caddy:caddy "$CADDY_ACCESS_LOG"
      sudo chmod 640 "$CADDY_ACCESS_LOG"
    fi
  fi
}

restore_caddy_config() {
  if [[ -n "$caddyfile_backup" ]]; then
    sudo mv -f "$caddyfile_backup" "$CADDYFILE"
  fi
  if [[ "$had_site_file" == "false" ]]; then
    sudo rm -f "$SITE_DEST"
  elif [[ -n "$site_backup" ]]; then
    sudo install -m 644 "$site_backup" "$SITE_DEST"
  fi
}

sudo install -d -m 755 "$SITES_DIR"

had_site_file=false
site_backup=""
if sudo test -e "$SITE_DEST"; then
  had_site_file=true
  site_backup="/tmp/habitpaw.caddy.bak.$(date +%Y%m%d%H%M%S).$$"
  sudo cp -p "$SITE_DEST" "$site_backup"
fi

rendered_caddy="$(mktemp /tmp/habitpaw.caddy.rendered.XXXXXX)"
cleanup_caddy_temps() {
  rm -f "$rendered_caddy"
  if [[ -n "$site_backup" ]]; then
    sudo rm -f "$site_backup"
  fi
}
trap cleanup_caddy_temps EXIT

: > "$rendered_caddy"
while IFS= read -r line || [[ -n "$line" ]]; do
  if [[ "$line" == "__HABITPAW_WWW_REDIRECT__" ]]; then
    if [[ -n "$www_redirect_block" ]]; then
      printf '%s\n' "$www_redirect_block" >> "$rendered_caddy"
    fi
  elif [[ "$line" == *"__HABITPAW_PRIMARY_DOMAINS__"* ]]; then
    printf '%s\n' "${line/__HABITPAW_PRIMARY_DOMAINS__/$primary_domains_str}" >> "$rendered_caddy"
  else
    printf '%s\n' "$line" >> "$rendered_caddy"
  fi
done < "$CADDY_SITE_SRC"

sudo install -m 644 "$rendered_caddy" "$SITE_DEST"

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

ensure_caddy_access_log

if ! sudo caddy validate --config "$CADDYFILE" --adapter caddyfile; then
  echo "ERROR: caddy validate failed; restoring previous Caddy configuration" >&2
  restore_caddy_config
  exit 1
fi

ensure_caddy_access_log

if ! sudo systemctl reload caddy; then
  echo "ERROR: caddy reload failed; restoring previous Caddy configuration" >&2
  restore_caddy_config
  echo "==> Recent Caddy journal logs:" >&2
  sudo journalctl -u caddy -n 20 --no-pager >&2 || true
  exit 1
fi

# f) Configure dedicated logrotate rule for habitpaw-backend only (never touch Harmony or global pm2-logrotate)
echo "==> Configuring /etc/logrotate.d/habitpaw-pm2"
LOGROTATE_DEST="/etc/logrotate.d/habitpaw-pm2"
logrotate_tmp="$(mktemp /tmp/habitpaw-pm2.logrotate.XXXXXX)"
cat > "$logrotate_tmp" <<'EOF'
/home/ubuntu/.pm2/logs/habitpaw-backend-*.log {
	daily
	rotate 14
	maxsize 10M
	compress
	delaycompress
	missingok
	notifempty
	copytruncate
	su ubuntu ubuntu
}
EOF
sudo install -o root -g root -m 644 "$logrotate_tmp" "$LOGROTATE_DEST"
rm -f "$logrotate_tmp"
sudo logrotate -d "$LOGROTATE_DEST" >/dev/null

# g) Configure idempotent daily pg_dump backup (03:30, keep 14 days)
echo "==> Ensuring daily PostgreSQL backup script and cron job (03:30)"
DAILY_BACKUP_SCRIPT="${BACKUP_DIR}/daily-backup.sh"
cat > "$DAILY_BACKUP_SCRIPT" <<EOF
#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="${BACKUP_DIR}"
mkdir -p "\$BACKUP_DIR"
ts="\$(date +%Y%m%d)"
tmp_file="\${BACKUP_DIR}/daily-\${ts}.sql.gz.tmp.\$\$"
out_file="\${BACKUP_DIR}/daily-\${ts}.sql.gz"
sudo -n -u postgres pg_dump habitpaw | gzip -c > "\$tmp_file"
chmod 600 "\$tmp_file"
mv -f "\$tmp_file" "\$out_file"
find "\$BACKUP_DIR" -maxdepth 1 -type f -name 'daily-*.sql.gz' -mtime +14 -delete
EOF
chmod 700 "$DAILY_BACKUP_SCRIPT"

CRON_TAG="# habitpaw-daily-pg-backup"
CRON_LINE="30 3 * * * ${DAILY_BACKUP_SCRIPT} >> ${BACKUP_DIR}/backup.log 2>&1 ${CRON_TAG}"
existing_cron="$(crontab -l 2>/dev/null || true)"
if ! printf '%s\n' "$existing_cron" | grep -Fq "$CRON_TAG"; then
  {
    if [[ -n "$existing_cron" ]]; then
      printf '%s\n' "$existing_cron"
    fi
    printf '%s\n' "$CRON_LINE"
  } | crontab -
  echo "   Installed cron job: $CRON_LINE"
else
  echo "   Daily backup cron job already present"
fi

echo "==> Server bootstrap completed."
