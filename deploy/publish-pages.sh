#!/usr/bin/env bash
# Publish web/ to the orphan gh-pages branch of GitHub Pages and optionally upload an APK to GitHub Releases.
# Never modifies the repository's main branch.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WEB_DIR="${REPO_ROOT}/web"
APP_JSON="${REPO_ROOT}/mobile/app.json"
PAGES_REPO="${PAGES_REPO:-Semi-Bicer/HabitPaw}"

DRY_RUN=false
APK_PATH=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [--dry-run] [--apk <path>]

Options:
  --dry-run      Print the publish plan without making any network writes or remote changes.
  --apk <path>   Upload the Android APK as 'habitpaw-android.apk' to GitHub Release v<version>-<versionCode>.
  -h, --help     Show this help message.

Environment variables:
  PAGES_REPO     Target GitHub repository in owner/name format (default: Semi-Bicer/HabitPaw)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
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

if [[ "$PAGES_REPO" != */* || -z "${PAGES_REPO%%/*}" || -z "${PAGES_REPO#*/}" ]]; then
  echo "ERROR: PAGES_REPO must be in owner/repo format (got: $PAGES_REPO)" >&2
  exit 1
fi

REPO_OWNER="${PAGES_REPO%%/*}"
REPO_NAME="${PAGES_REPO#*/}"
OWNER_LOWER="$(printf '%s' "$REPO_OWNER" | tr '[:upper:]' '[:lower:]')"
PAGES_URL="https://${OWNER_LOWER}.github.io/${REPO_NAME}"
REMOTE_GIT_URL="git@github.com:${PAGES_REPO}.git"

for cmd in git gh node sha256sum; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command not found in PATH: $cmd" >&2
    exit 1
  fi
done

if [[ ! -f "${WEB_DIR}/index.html" ]]; then
  echo "ERROR: Missing ${WEB_DIR}/index.html" >&2
  exit 1
fi

SRC_SHA="$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo 'unknown')"
COMMIT_MSG="site: ${SRC_SHA}"

RELEASE_TAG=""
APK_SHA256=""
if [[ -n "$APK_PATH" ]]; then
  if [[ ! -f "$APP_JSON" ]]; then
    echo "ERROR: Missing ${APP_JSON} to read version and versionCode" >&2
    exit 1
  fi
  RELEASE_TAG="$(node -e '
    const fs = require("fs");
    const app = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const ver = app.expo && app.expo.version;
    const code = app.expo && app.expo.android && app.expo.android.versionCode;
    if (!ver || code === undefined || code === null) {
      console.error("ERROR: Missing expo.version or expo.android.versionCode in mobile/app.json");
      process.exit(1);
    }
    console.log(`v${ver}-${code}`);
  ' "$APP_JSON")"

  if [[ -f "$APK_PATH" ]]; then
    APK_SHA256="$(sha256sum "$APK_PATH" | awk '{print $1}')"
  elif [[ "$DRY_RUN" == "true" ]]; then
    echo "WARNING: APK file not found at $APK_PATH (would fail on real publish)." >&2
    APK_SHA256="<missing-apk-sha256>"
  else
    echo "ERROR: APK file not found: $APK_PATH" >&2
    exit 1
  fi
fi

if [[ "$DRY_RUN" == "true" ]]; then
  cat <<EOF
=== HabitPaw GitHub Pages Publish Plan (DRY RUN) ===
Repo root   : $REPO_ROOT
Web dir     : $WEB_DIR
Target repo : $PAGES_REPO
Remote URL  : $REMOTE_GIT_URL
Branch      : gh-pages (orphan; main branch is never modified)
Pages URL   : ${PAGES_URL}/
Commit msg  : $COMMIT_MSG
APK path    : ${APK_PATH:-<none>}
EOF
  if [[ -n "$APK_PATH" ]]; then
    cat <<EOF
Release tag : $RELEASE_TAG
Asset name  : habitpaw-android.apk
APK SHA-256 : $APK_SHA256
EOF
  fi
  cat <<EOF

Steps that would run:
  1. Verify active gh session matches repository owner '${REPO_OWNER}' (gh api user --jq '.login').
  2. Copy '${WEB_DIR}/' contents into a temporary directory and ensure '.nojekyll' exists.
  3. Initialize a fresh git repository in the temporary directory, create single orphan commit '${COMMIT_MSG}', and run:
     git push --force ${REMOTE_GIT_URL} HEAD:gh-pages
  4. Check GitHub Pages configuration on repos/${PAGES_REPO}/pages:
     - If disabled: gh api -X POST repos/${PAGES_REPO}/pages -f 'source[branch]=gh-pages' -f 'source[path]=/'
     - If enabled:  gh api -X PUT repos/${PAGES_REPO}/pages -f 'source[branch]=gh-pages' -f 'source[path]=/'
EOF
  if [[ -n "$APK_PATH" ]]; then
    cat <<EOF
  5. Copy '${APK_PATH}' to '<temp>/habitpaw-android.apk' and publish to GitHub Release '${RELEASE_TAG}' on '${PAGES_REPO}':
     - If release '${RELEASE_TAG}' does not exist: gh release create '${RELEASE_TAG}' '<temp>/habitpaw-android.apk' --repo '${PAGES_REPO}' --title 'HabitPaw ${RELEASE_TAG}' --notes '...SHA-256: ${APK_SHA256}...'
     - If release '${RELEASE_TAG}' exists:         gh release upload '${RELEASE_TAG}' '<temp>/habitpaw-android.apk' --repo '${PAGES_REPO}' --clobber (and update release notes with SHA-256)
  6. Print published site URL (${PAGES_URL}/) and APK download URL (https://github.com/${PAGES_REPO}/releases/latest/download/habitpaw-android.apk).
EOF
  else
    echo "  5. Print published site URL (${PAGES_URL}/)."
  fi
  exit 0
fi

# 1. Verify gh session matches repository owner
GH_USER="$(gh api user --jq '.login')"
if [[ "${GH_USER,,}" != "${REPO_OWNER,,}" ]]; then
  echo "ERROR: Active gh account '${GH_USER}' does not match repository owner '${REPO_OWNER}'." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/habitpaw-pages.XXXXXX")"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

# 2. Copy web/ + .nojekyll into temporary directory
SITE_DIR="${TMP_DIR}/site"
mkdir -p "$SITE_DIR"
cp -a "${WEB_DIR}/." "${SITE_DIR}/"
: > "${SITE_DIR}/.nojekyll"

# 3. Orphan git init, single commit, force push to gh-pages (never touching main)
git -C "$SITE_DIR" init -b gh-pages -q
if ! git -C "$SITE_DIR" config user.name >/dev/null 2>&1; then
  git_name="$(git -C "$REPO_ROOT" config user.name 2>/dev/null || echo 'HabitPaw Deploy')"
  git -C "$SITE_DIR" config user.name "$git_name"
fi
if ! git -C "$SITE_DIR" config user.email >/dev/null 2>&1; then
  git_email="$(git -C "$REPO_ROOT" config user.email 2>/dev/null || echo 'habitpaw@harmony.engineer')"
  git -C "$SITE_DIR" config user.email "$git_email"
fi

git -C "$SITE_DIR" add -A
git -C "$SITE_DIR" commit -q -m "$COMMIT_MSG"
git -C "$SITE_DIR" push --force "$REMOTE_GIT_URL" HEAD:gh-pages

# 4. Enable or update GitHub Pages source
if gh api "repos/${PAGES_REPO}/pages" >/dev/null 2>&1; then
  gh api -X PUT "repos/${PAGES_REPO}/pages" -f 'source[branch]=gh-pages' -f 'source[path]=/' >/dev/null
else
  gh api -X POST "repos/${PAGES_REPO}/pages" -f 'source[branch]=gh-pages' -f 'source[path]=/' >/dev/null
fi

# 5. Optional APK upload to GitHub Release
if [[ -n "$APK_PATH" ]]; then
  APK_STAGE_DIR="${TMP_DIR}/apk"
  mkdir -p "$APK_STAGE_DIR"
  APK_STAGE="${APK_STAGE_DIR}/habitpaw-android.apk"
  cp "$APK_PATH" "$APK_STAGE"

  RELEASE_NOTES="$(cat <<EOF
HabitPaw Android APK (${RELEASE_TAG})

- Asset: \`habitpaw-android.apk\`
- SHA-256: \`${APK_SHA256}\`
EOF
)"

  if gh release view "$RELEASE_TAG" --repo "$PAGES_REPO" >/dev/null 2>&1; then
    gh release upload "$RELEASE_TAG" "$APK_STAGE" --repo "$PAGES_REPO" --clobber
    gh release edit "$RELEASE_TAG" --repo "$PAGES_REPO" --notes "$RELEASE_NOTES" >/dev/null
  else
    gh release create "$RELEASE_TAG" "$APK_STAGE" \
      --repo "$PAGES_REPO" \
      --title "HabitPaw ${RELEASE_TAG}" \
      --notes "$RELEASE_NOTES"
  fi
fi

# 6. Print published URL
echo "Published site: ${PAGES_URL}/"
if [[ -n "$APK_PATH" ]]; then
  echo "APK download: https://github.com/${PAGES_REPO}/releases/latest/download/habitpaw-android.apk"
fi
