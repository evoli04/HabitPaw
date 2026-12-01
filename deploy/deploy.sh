#!/usr/bin/env bash
# Local deploy script for HabitPaw backend. Safe to invoke from any cwd.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="${REPO_ROOT}/backend"

HABITPAW_SSH_KEY="${HABITPAW_SSH_KEY:-$HOME/.ssh/ssh-key-2026-06-12.key}"
HABITPAW_SSH_HOST="${HABITPAW_SSH_HOST:-92.5.114.10}"
HABITPAW_SSH_USER="${HABITPAW_SSH_USER:-ubuntu}"
HABITPAW_REMOTE_DIR="${HABITPAW_REMOTE_DIR:-/home/ubuntu/HabitPaw/backend}"

DRY_RUN=false
SKIP_BUILD=false
BOOTSTRAP=false

usage() {
  cat <<EOF
Usage: $(basename "$0") [--dry-run] [--skip-build] [--bootstrap]

Flags:
  --dry-run     Print the deployment plan without making any changes.
  --skip-build  Skip local npm ci, prisma generate, and npm run build.
  --bootstrap   Copy and run deploy/server-bootstrap.sh and Caddy site config first.
  -h, --help    Show this help message.

Environment overrides:
  HABITPAW_SSH_KEY     (default: $HOME/.ssh/ssh-key-2026-06-12.key)
  HABITPAW_SSH_HOST    (default: 92.5.114.10)
  HABITPAW_SSH_USER    (default: ubuntu)
  HABITPAW_REMOTE_DIR  (default: /home/ubuntu/HabitPaw/backend)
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

# a) Preflight
if [[ ! -f "${BACKEND_DIR}/package-lock.json" ]]; then
  echo "ERROR: Missing required file: ${BACKEND_DIR}/package-lock.json" >&2
  exit 1
fi

if [[ ! -f "${BACKEND_DIR}/package.json" || ! -f "${BACKEND_DIR}/prisma/schema.prisma" ]]; then
  echo "ERROR: Missing backend/package.json or backend/prisma/schema.prisma" >&2
  exit 1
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
SSH target  : $SSH_TARGET
SSH key     : $HABITPAW_SSH_KEY (IdentitiesOnly=yes)
Remote dir  : $HABITPAW_REMOTE_DIR
Bootstrap   : $BOOTSTRAP
Skip build  : $SKIP_BUILD

Steps that would run:
EOF
  if [[ "$BOOTSTRAP" == "true" ]]; then
    echo "  1. Upload deploy/server-bootstrap.sh & deploy/caddy/habitpaw.caddy and run server-bootstrap.sh on $SSH_TARGET"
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
  4. On $SSH_TARGET (single SSH session, nvm loaded; live npm/prisma/pm2 output on stderr):
     - npm ci --omit=dev --no-audit --no-fund
     - npx prisma generate
     - npx prisma migrate deploy
     - Only after the above succeed: rm -rf dist.prev; if dist exists mv dist dist.prev; mv dist.next dist
     - pm2 startOrReload ecosystem.config.cjs --update-env
     - pm2 save
  5. Health checks:
     - Remote: curl -fsS http://127.0.0.1:3002/api/health (up to 10 retries, 2 s apart; on failure print last 50 lines of pm2 logs habitpaw-backend, automatically roll back dist -> dist.failed-<timestamp> and dist.prev -> dist + pm2 reload habitpaw-backend --update-env if dist.prev exists, and exit 1)
     - Local:  curl -fsS http://${HABITPAW_SSH_HOST}/api/health
  6. Summary: print status, memory, and restarts for habitpaw-backend.
EOF
  exit 0
fi

# Optional bootstrap before build/upload
if [[ "$BOOTSTRAP" == "true" ]]; then
  echo "==> Running server bootstrap on $SSH_TARGET"
  printf -v remote_dir_q '%q' "$HABITPAW_REMOTE_DIR"
  tar -C "$SCRIPT_DIR" -cf - server-bootstrap.sh caddy/habitpaw.caddy \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" \
      "set -euo pipefail; tmp_dir=\$(mktemp -d /tmp/habitpaw-bootstrap.XXXXXX); trap 'rm -rf \"\$tmp_dir\"' EXIT; tar -C \"\$tmp_dir\" -xf -; HABITPAW_REMOTE_DIR=${remote_dir_q} bash \"\$tmp_dir/server-bootstrap.sh\" \"\$tmp_dir/caddy/habitpaw.caddy\""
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
  echo "==> Uploading artifacts via rsync"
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
  echo "==> Uploading artifacts via tar over ssh (rsync unavailable)"
  printf -v remote_dir_q '%q' "$HABITPAW_REMOTE_DIR"
  tar -C "$BACKEND_DIR" -cf - dist \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "set -euo pipefail; tmp_dir=\$(mktemp -d ${remote_dir_q}/.dist.tmp.XXXXXX); trap 'rm -rf \"\$tmp_dir\"' EXIT; tar -C \"\$tmp_dir\" -xf -; rm -rf -- ${remote_dir_q}/dist.next; mv \"\$tmp_dir/dist\" ${remote_dir_q}/dist.next"
  tar -C "$BACKEND_DIR" -cf - package.json package-lock.json prisma/schema.prisma prisma/migrations \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "rm -rf -- ${remote_dir_q}/prisma/migrations && tar -C ${remote_dir_q} -xf -"
  tar -C "$SCRIPT_DIR" -cf - ecosystem.config.cjs \
    | ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "tar -C ${remote_dir_q} -xf -"
fi

# d) Install production dependencies, run migrations, swap dist, reload PM2, and verify local health
echo "==> Installing dependencies, running migrations, and reloading habitpaw-backend"
summary="$(ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- "$HABITPAW_REMOTE_DIR" <<'REMOTE'
set -euo pipefail
remote_dir="$1"

if [[ -d "/home/ubuntu/.nvm/versions/node/v22.22.3/bin" ]]; then
  export PATH="/home/ubuntu/.nvm/versions/node/v22.22.3/bin:$PATH"
fi
if ! command -v node >/dev/null 2>&1 && [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  set +u
  # shellcheck source=/dev/null
  source "${HOME}/.nvm/nvm.sh" 1>&2
  set -u
fi

cd "$remote_dir"
npm ci --omit=dev --no-audit --no-fund 1>&2
npx prisma generate 1>&2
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
  if curl -fsS http://127.0.0.1:3002/api/health >/dev/null; then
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

# e) Public health check through Caddy
echo "==> Checking public health (http://${HABITPAW_SSH_HOST}/api/health)"
curl -fsS "http://${HABITPAW_SSH_HOST}/api/health"
echo

# f) Summary
echo "==> Summary"
echo "$summary"
