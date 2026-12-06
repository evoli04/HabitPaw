#!/usr/bin/env bash
# Local deploy script for HabitPaw backend, static web site, and Android APK.
# Safe to invoke from any cwd.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="${REPO_ROOT}/backend"
WEB_DIR="${REPO_ROOT}/web"

HABITPAW_SSH_KEY="${HABITPAW_SSH_KEY:-$HOME/.ssh/ssh-key-2026-06-12.key}"
HABITPAW_SSH_HOST="${HABITPAW_SSH_HOST:-92.5.114.10}"
HABITPAW_SSH_USER="${HABITPAW_SSH_USER:-ubuntu}"
HABITPAW_REMOTE_DIR="${HABITPAW_REMOTE_DIR:-/home/ubuntu/HabitPaw/backend}"
HABITPAW_WEB_DIR="${HABITPAW_WEB_DIR:-/var/www/habitpaw}"
HABITPAW_DOMAINS="${HABITPAW_DOMAINS:-}"
HABITPAW_SMOKE="${HABITPAW_SMOKE:-0}"

DRY_RUN=false
SKIP_BUILD=false
BOOTSTRAP=false
DEPLOY_WEB=false
APK_PATH=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [--dry-run] [--skip-build] [--bootstrap] [--web] [--apk <path>] [--domains "<list>"]

Flags:
  --dry-run           Print the deployment plan without making any changes or SSH connections.
  --skip-build        Skip local npm ci, prisma generate, and npm run build.
  --bootstrap         Copy and run deploy/server-bootstrap.sh and Caddy site config first.
  --web               Sync web/ static site to ${HABITPAW_WEB_DIR}/ as an optional mirror (preserving downloads/).
  --apk <path>        Upload Android APK to ${HABITPAW_WEB_DIR}/downloads/habitpaw-latest.apk (optional server mirror).
  --domains "<list>"  Space-separated domain list passed as HABITPAW_DOMAINS to bootstrap (e.g. "habitpaw.harmony.engineer").
  -h, --help          Show this help message.

Environment overrides:
  HABITPAW_SSH_KEY     (default: $HOME/.ssh/ssh-key-2026-06-12.key)
  HABITPAW_SSH_HOST    (default: 92.5.114.10)
  HABITPAW_SSH_USER    (default: ubuntu)
  HABITPAW_REMOTE_DIR  (default: /home/ubuntu/HabitPaw/backend)
  HABITPAW_WEB_DIR     (default: /var/www/habitpaw)
  HABITPAW_DOMAINS     (default: 92-5-114-10.sslip.io during bootstrap; production: habitpaw.harmony.engineer)
  HABITPAW_SMOKE       (set to 1 to run deploy/smoke-test.mjs after public health check)

Examples:
  $(basename "$0") --bootstrap --domains "habitpaw.harmony.engineer"
  $(basename "$0") --dry-run --domains "habitpaw.harmony.engineer"
  HABITPAW_SMOKE=1 $(basename "$0") --domains "habitpaw.harmony.engineer"

Note:
  Canonical static web hosting and APK downloads live on GitHub Pages/Releases (see deploy/publish-pages.sh).
  Use --web and --apk here only if you also want an optional mirror on the VPS.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --skip-build)
      SKIP_BUILD=true
      shift
      ;;
    --bootstrap)
      BOOTSTRAP=true
      shift
      ;;
    --web)
      DEPLOY_WEB=true
      shift
      ;;
    --apk)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --apk requires a file path argument" >&2
        exit 1
      fi
      APK_PATH="$2"
      shift 2
      ;;
    --domains)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --domains requires a non-empty domain list" >&2
        exit 1
      fi
      HABITPAW_DOMAINS="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

SSH_TARGET="${HABITPAW_SSH_USER}@${HABITPAW_SSH_HOST}"
SSH_OPTS=(
  -i "$HABITPAW_SSH_KEY"
  -o IdentitiesOnly=yes
  -o BatchMode=yes
)

# Determine primary public health URL (HTTPS domain when provided, else transition IP)
PRIMARY_PUBLIC_DOMAIN=""
if [[ -n "$HABITPAW_DOMAINS" ]]; then
  read -r -a _domains <<< "$HABITPAW_DOMAINS"
  for _d in "${_domains[@]}"; do
    [[ -z "$_d" ]] && continue
    if [[ "$_d" != www.* ]]; then
      PRIMARY_PUBLIC_DOMAIN="$_d"
      break
    fi
  done
  if [[ -z "$PRIMARY_PUBLIC_DOMAIN" && ${#_domains[@]} -gt 0 ]]; then
    PRIMARY_PUBLIC_DOMAIN="${_domains[0]}"
  fi
fi

if [[ -n "$PRIMARY_PUBLIC_DOMAIN" ]]; then
  PUBLIC_HEALTH_URL="https://${PRIMARY_PUBLIC_DOMAIN}/api/health"
else
  PUBLIC_HEALTH_URL="http://${HABITPAW_SSH_HOST}/api/health"
fi
PUBLIC_API_URL="${PUBLIC_HEALTH_URL%/health}"

# a) Preflight
if [[ ! -f "${BACKEND_DIR}/package-lock.json" ]]; then
  echo "ERROR: Missing required file: ${BACKEND_DIR}/package-lock.json" >&2
  exit 1
fi

if [[ ! -f "${BACKEND_DIR}/package.json" || ! -f "${BACKEND_DIR}/prisma/schema.prisma" ]]; then
  echo "ERROR: Missing backend/package.json or backend/prisma/schema.prisma" >&2
  exit 1
fi

if [[ "$DEPLOY_WEB" == "true" && ! -f "${WEB_DIR}/index.html" ]]; then
  echo "ERROR: Missing web/index.html for --web deploy" >&2
  exit 1
fi

if [[ -n "$APK_PATH" && ! -f "$APK_PATH" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "WARNING: APK file not found at $APK_PATH (would fail on real deploy)." >&2
  else
    echo "ERROR: APK file not found: $APK_PATH" >&2
    exit 1
  fi
fi

if command -v git >/dev/null 2>&1 && [[ -d "${REPO_ROOT}/.git" ]]; then
  if [[ -n "$(git -C "$REPO_ROOT" status --porcelain)" ]]; then
    echo "WARNING: Git working tree is dirty; uncommitted changes may be built/deployed." >&2
  fi
fi

if [[ ! -f "$HABITPAW_SSH_KEY" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "WARNING: SSH key file not found at $HABITPAW_SSH_KEY (would fail on real deploy)." >&2
  else
    echo "ERROR: SSH key file not found: $HABITPAW_SSH_KEY" >&2
    exit 1
  fi
fi

if [[ "$DRY_RUN" == "true" ]]; then
  cat <<EOF
=== HabitPaw Deploy Plan (DRY RUN) ===
Repo root   : $REPO_ROOT
Backend dir : $BACKEND_DIR
Web dir     : $WEB_DIR (deploy: $DEPLOY_WEB -> $HABITPAW_WEB_DIR)
APK path    : ${APK_PATH:-<none>}
SSH target  : $SSH_TARGET
SSH key     : $HABITPAW_SSH_KEY (IdentitiesOnly=yes)
Remote dir  : $HABITPAW_REMOTE_DIR
Domains     : ${HABITPAW_DOMAINS:-<not set; bootstrap defaults to 92-5-114-10.sslip.io, production: habitpaw.harmony.engineer>}
Bootstrap   : $BOOTSTRAP
Skip build  : $SKIP_BUILD

Steps that would run:
EOF
  if [[ "$BOOTSTRAP" == "true" ]]; then
    echo "  1. Upload deploy/server-bootstrap.sh & deploy/caddy/habitpaw.caddy and run server-bootstrap.sh on $SSH_TARGET with HABITPAW_DOMAINS='${HABITPAW_DOMAINS:-92-5-114-10.sslip.io}' (creates $HABITPAW_WEB_DIR + downloads/, configures Caddy + /etc/logrotate.d/habitpaw-pm2 + daily pg_dump cron)"
  elif [[ -n "$HABITPAW_DOMAINS" ]]; then
    echo "  1. Note: --domains '$HABITPAW_DOMAINS' provided without --bootstrap; Caddy config on $SSH_TARGET is updated only when --bootstrap is also specified"
  fi
  if [[ "$SKIP_BUILD" == "false" ]]; then
    echo "  2. In $BACKEND_DIR: npm ci && npx prisma generate && npm run build"
  else
    echo "  2. Skip local build (using existing $BACKEND_DIR/dist)"
  fi
  cat <<EOF
  3. On $SSH_TARGET: prepare $HABITPAW_REMOTE_DIR (leaving live dist/ untouched) and upload (rsync or tar fallback):
     - dist/ -> $HABITPAW_REMOTE_DIR/dist.next/ (rsync --delete into dist.next/, or tar into temp dir then rename to dist.next)
     - package.json, package-lock.json
     - prisma/schema.prisma, prisma/migrations/ (excluding migrations_supabase_archive)
     - deploy/ecosystem.config.cjs -> $HABITPAW_REMOTE_DIR/ecosystem.config.cjs
  4. On $SSH_TARGET (single SSH session, nvm default loaded; live npm/prisma/pm2 output on stderr):
     - npm ci --omit=dev --no-audit --no-fund
     - npx prisma generate
     - Pre-migrate PostgreSQL backup: /home/ubuntu/HabitPaw/backups/pre-migrate-<UTC-ts>.sql.gz (retain latest 10)
     - npx prisma migrate deploy
     - Only after the above succeed: rm -rf dist.prev; if dist exists mv dist dist.prev; mv dist.next dist
     - pm2 startOrReload ecosystem.config.cjs --update-env
     - pm2 save
EOF
  if [[ "$DEPLOY_WEB" == "true" ]]; then
    echo "  5a. Sync static site (optional server mirror): $WEB_DIR/ -> ${SSH_TARGET}:${HABITPAW_WEB_DIR}/ (rsync --delete --exclude='downloads/' --exclude='downloads', preserving downloads/)"
  fi
  if [[ -n "$APK_PATH" ]]; then
    echo "  5b. Upload Android APK (optional server mirror): $APK_PATH -> ${SSH_TARGET}:${HABITPAW_WEB_DIR}/downloads/habitpaw-latest.apk"
  fi
  cat <<EOF
  6. Health checks (expects JSON status=='ok' and db=='up' if present):
     - Remote: curl -fsS http://127.0.0.1:3002/api/health (up to 10 retries, 2 s apart; on failure print last 50 lines of pm2 logs habitpaw-backend, automatically roll back dist -> dist.failed-<timestamp> and dist.prev -> dist + pm2 reload habitpaw-backend --update-env if dist.prev exists, and exit 1)
     - Public: curl -fsS $PUBLIC_HEALTH_URL
EOF
  if [[ "$HABITPAW_SMOKE" == "1" ]]; then
    echo "  6b. Post-deploy smoke test (HABITPAW_SMOKE=1): node deploy/smoke-test.mjs $PUBLIC_API_URL"
  else
    echo "  6b. Post-deploy smoke test: skipped (set HABITPAW_SMOKE=1 to run node deploy/smoke-test.mjs $PUBLIC_API_URL)"
  fi
  echo "  7. Summary: print status, memory, and restarts for habitpaw-backend."
  exit 0
fi

# Optional bootstrap before build/upload
if [[ "$BOOTSTRAP" == "true" ]]; then
  echo "==> Running server bootstrap on $SSH_TARGET"
  printf -v remote_dir_q '%q' "$HABITPAW_REMOTE_DIR"
  printf -v web_dir_q '%q' "$HABITPAW_WEB_DIR"
  printf -v domains_q '%q' "${HABITPAW_DOMAINS:-92-5-114-10.sslip.io}"
  tar -C "$SCRIPT_DIR" -cf - server-bootstrap.sh caddy/habitpaw.caddy \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" \
      "set -euo pipefail; tmp_dir=\$(mktemp -d /tmp/habitpaw-bootstrap.XXXXXX); trap 'rm -rf \"\$tmp_dir\"' EXIT; tar -C \"\$tmp_dir\" -xf -; HABITPAW_REMOTE_DIR=${remote_dir_q} HABITPAW_WEB_DIR=${web_dir_q} HABITPAW_DOMAINS=${domains_q} bash \"\$tmp_dir/server-bootstrap.sh\" \"\$tmp_dir/caddy/habitpaw.caddy\""
elif [[ -n "$HABITPAW_DOMAINS" ]]; then
  echo "WARNING: --domains was provided without --bootstrap; Caddy site domains on $SSH_TARGET will not be updated unless --bootstrap is passed." >&2
fi

# b) Local build
if [[ "$SKIP_BUILD" == "false" ]]; then
  echo "==> Building backend locally in $BACKEND_DIR"
  (
    cd "$BACKEND_DIR"
    npm ci
    npx prisma generate
    npm run build
  )
else
  echo "==> Skipping local build (--skip-build)"
fi

if [[ ! -f "${BACKEND_DIR}/dist/main.js" ]]; then
  echo "ERROR: Build artifact missing: ${BACKEND_DIR}/dist/main.js" >&2
  exit 1
fi

if [[ ! -d "${BACKEND_DIR}/prisma/migrations" ]]; then
  echo "ERROR: Migrations directory missing: ${BACKEND_DIR}/prisma/migrations" >&2
  exit 1
fi

# c) Upload artifacts (never .env, node_modules, or migrations_supabase_archive)
echo "==> Preparing remote directory (staging into dist.next)"
ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- "$HABITPAW_REMOTE_DIR" <<'REMOTE'
set -euo pipefail
remote_dir="$1"
mkdir -p "$remote_dir" "$remote_dir/prisma" "$remote_dir/dist.next"
REMOTE

use_rsync=false
if command -v rsync >/dev/null 2>&1 \
  && ssh "${SSH_OPTS[@]}" "$SSH_TARGET" 'command -v rsync >/dev/null 2>&1'; then
  use_rsync=true
fi

if [[ "$use_rsync" == "true" ]]; then
  echo "==> Uploading backend artifacts via rsync"
  printf -v rsh_cmd 'ssh -i %q -o IdentitiesOnly=yes -o BatchMode=yes' "$HABITPAW_SSH_KEY"
  rsync -az --delete -e "$rsh_cmd" \
    "${BACKEND_DIR}/dist/" "${SSH_TARGET}:${HABITPAW_REMOTE_DIR}/dist.next/"
  rsync -az --delete -e "$rsh_cmd" \
    "${BACKEND_DIR}/prisma/migrations/" "${SSH_TARGET}:${HABITPAW_REMOTE_DIR}/prisma/migrations/"
  rsync -az -e "$rsh_cmd" \
    "${BACKEND_DIR}/package.json" \
    "${BACKEND_DIR}/package-lock.json" \
    "${SCRIPT_DIR}/ecosystem.config.cjs" \
    "${SSH_TARGET}:${HABITPAW_REMOTE_DIR}/"
  rsync -az -e "$rsh_cmd" \
    "${BACKEND_DIR}/prisma/schema.prisma" \
    "${SSH_TARGET}:${HABITPAW_REMOTE_DIR}/prisma/schema.prisma"
else
  echo "==> Uploading backend artifacts via tar over ssh (rsync unavailable)"
  printf -v remote_dir_q '%q' "$HABITPAW_REMOTE_DIR"
  tar -C "$BACKEND_DIR" -cf - dist \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "set -euo pipefail; tmp_dir=\$(mktemp -d ${remote_dir_q}/.dist.tmp.XXXXXX); trap 'rm -rf \"\$tmp_dir\"' EXIT; tar -C \"\$tmp_dir\" -xf -; rm -rf -- ${remote_dir_q}/dist.next; mv \"\$tmp_dir/dist\" ${remote_dir_q}/dist.next"
  tar -C "$BACKEND_DIR" -cf - package.json package-lock.json prisma/schema.prisma prisma/migrations \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "rm -rf -- ${remote_dir_q}/prisma/migrations && tar -C ${remote_dir_q} -xf -"
  tar -C "$SCRIPT_DIR" -cf - ecosystem.config.cjs \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "tar -C ${remote_dir_q} -xf -"
fi

# d) Install production dependencies, back up DB, run migrations, swap dist, reload PM2, and verify local health
echo "==> Installing dependencies, backing up database, running migrations, and reloading habitpaw-backend"
summary="$(ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- "$HABITPAW_REMOTE_DIR" <<'REMOTE'
set -euo pipefail
remote_dir="$1"

if [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  set +u
  # shellcheck source=/dev/null
  source "${HOME}/.nvm/nvm.sh" 1>&2
  nvm use default 1>&2 || true
  set -u
fi

cd "$remote_dir"
npm ci --omit=dev --no-audit --no-fund 1>&2
npx prisma generate 1>&2

echo "==> Creating pre-migrate PostgreSQL backup" >&2
backup_dir="/home/ubuntu/HabitPaw/backups"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
backup_ts="$(date -u +%Y%m%dT%H%M%SZ)"
backup_tmp="${backup_dir}/pre-migrate-${backup_ts}.sql.gz.tmp.$$"
backup_out="${backup_dir}/pre-migrate-${backup_ts}.sql.gz"
sudo -n -u postgres pg_dump habitpaw | gzip -c > "$backup_tmp"
chmod 600 "$backup_tmp"
mv -f "$backup_tmp" "$backup_out"
ls -1t "${backup_dir}"/pre-migrate-*.sql.gz 2>/dev/null | tail -n +11 | xargs -r rm -f

npx prisma migrate deploy 1>&2

echo "==> Rotating dist.next -> dist" >&2
rm -rf "$remote_dir/dist.prev"
if [[ -d "$remote_dir/dist" ]]; then
  mv "$remote_dir/dist" "$remote_dir/dist.prev"
fi
mv "$remote_dir/dist.next" "$remote_dir/dist"

pm2 startOrReload ecosystem.config.cjs --update-env 1>&2
pm2 save 1>&2

echo "==> Checking remote health (http://127.0.0.1:3002/api/health)" >&2
healthy=false
for attempt in $(seq 1 10); do
  if body="$(curl -fsS http://127.0.0.1:3002/api/health 2>/dev/null)" && printf '%s' "$body" | node -e '
    const fs = require("fs");
    const data = JSON.parse(fs.readFileSync(0, "utf8"));
    if (data.status !== "ok") process.exit(1);
    if (data.db !== undefined && data.db !== "up") process.exit(1);
  '; then
    healthy=true
    break
  fi
  if (( attempt < 10 )); then
    sleep 2
  fi
done

if [[ "$healthy" != "true" ]]; then
  echo "ERROR: habitpaw-backend failed remote health check after 10 attempts" >&2
  pm2 logs habitpaw-backend --lines 50 --nostream 1>&2 || true
  if [[ -d "$remote_dir/dist.prev" ]]; then
    ts="$(date -u +%Y%m%dT%H%M%SZ)"
    echo "==> Rolling back to dist.prev (moving failed dist to dist.failed-${ts})" >&2
    if [[ -d "$remote_dir/dist" ]]; then
      mv "$remote_dir/dist" "$remote_dir/dist.failed-${ts}"
    fi
    mv "$remote_dir/dist.prev" "$remote_dir/dist"
    if pm2 reload habitpaw-backend --update-env 1>&2; then
      echo "ERROR: Remote health check failed; automatically rolled back habitpaw-backend to dist.prev (failed build saved as dist.failed-${ts})." >&2
    else
      echo "ERROR: Remote health check failed; restored dist.prev (failed build saved as dist.failed-${ts}), but pm2 reload habitpaw-backend failed." >&2
    fi
  else
    echo "ERROR: Remote health check failed and no dist.prev exists for automatic rollback." >&2
  fi
  exit 1
fi

pm2 jlist | node -e '
  const fs = require("fs");
  const list = JSON.parse(fs.readFileSync(0, "utf8"));
  const app = list.find((item) => item.name === "habitpaw-backend");
  if (!app) {
    console.error("ERROR: habitpaw-backend not found in pm2 jlist");
    process.exit(1);
  }
  const status = app.pm2_env && app.pm2_env.status ? app.pm2_env.status : "unknown";
  const memMb = app.monit && typeof app.monit.memory === "number"
    ? (app.monit.memory / 1048576).toFixed(1) + " MB"
    : "unknown";
  const restarts = app.pm2_env && typeof app.pm2_env.restart_time === "number"
    ? app.pm2_env.restart_time
    : "unknown";
  console.log(`habitpaw-backend: status=${status}, memory=${memMb}, restarts=${restarts}`);
'
REMOTE
)"

# e) Sync static website (--web) preserving downloads/
if [[ "$DEPLOY_WEB" == "true" ]]; then
  echo "==> Syncing static website ($WEB_DIR -> ${SSH_TARGET}:${HABITPAW_WEB_DIR}/)"
  ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- "$HABITPAW_WEB_DIR" <<'REMOTE'
set -euo pipefail
web_dir="$1"
mkdir -p "$web_dir" "${web_dir}/downloads"
REMOTE
  if [[ "$use_rsync" == "true" ]]; then
    printf -v rsh_cmd 'ssh -i %q -o IdentitiesOnly=yes -o BatchMode=yes' "$HABITPAW_SSH_KEY"
    rsync -az --delete --exclude='downloads/' --exclude='downloads' -e "$rsh_cmd" \
      "${WEB_DIR}/" "${SSH_TARGET}:${HABITPAW_WEB_DIR}/"
  else
    printf -v web_dir_q '%q' "$HABITPAW_WEB_DIR"
    tar -C "$WEB_DIR" -cf - . \
      | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "set -euo pipefail; tar -C ${web_dir_q} -xf -"
  fi
fi

# f) Upload Android APK (--apk)
if [[ -n "$APK_PATH" ]]; then
  echo "==> Uploading Android APK ($APK_PATH -> ${SSH_TARGET}:${HABITPAW_WEB_DIR}/downloads/habitpaw-latest.apk)"
  ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- "$HABITPAW_WEB_DIR" <<'REMOTE'
set -euo pipefail
web_dir="$1"
mkdir -p "${web_dir}/downloads"
REMOTE
  if [[ "$use_rsync" == "true" ]]; then
    printf -v rsh_cmd 'ssh -i %q -o IdentitiesOnly=yes -o BatchMode=yes' "$HABITPAW_SSH_KEY"
    rsync -az --chmod=F644 -e "$rsh_cmd" \
      "$APK_PATH" "${SSH_TARGET}:${HABITPAW_WEB_DIR}/downloads/habitpaw-latest.apk"
  else
    printf -v web_dir_q '%q' "$HABITPAW_WEB_DIR"
    cat "$APK_PATH" \
      | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "set -euo pipefail; tmp_apk=\$(mktemp ${web_dir_q}/downloads/.habitpaw-latest.apk.XXXXXX); cat > \"\$tmp_apk\"; chmod 644 \"\$tmp_apk\"; mv -f \"\$tmp_apk\" ${web_dir_q}/downloads/habitpaw-latest.apk"
  fi
fi

# g) Public health check through Caddy
echo "==> Checking public health ($PUBLIC_HEALTH_URL)"
public_health="$(curl -fsS "$PUBLIC_HEALTH_URL")"
printf '%s' "$public_health" | node -e '
  const fs = require("fs");
  const data = JSON.parse(fs.readFileSync(0, "utf8"));
  if (data.status !== "ok") process.exit(1);
  if (data.db !== undefined && data.db !== "up") process.exit(1);
'
echo "$public_health"

if [[ "$HABITPAW_SMOKE" == "1" ]]; then
  echo "==> Running post-deploy API smoke test ($PUBLIC_API_URL)"
  node "${SCRIPT_DIR}/smoke-test.mjs" "$PUBLIC_API_URL"
fi

# h) Summary
echo "==> Summary"
echo "$summary"
