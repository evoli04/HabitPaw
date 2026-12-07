#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

CHANNEL="${1:-}"
if [[ "$CHANNEL" != "preview" && "$CHANNEL" != "production" ]]; then
  echo "Hata: Kanal 'preview' veya 'production' olmalidir." >&2
  echo "Kullanim: bash mobile/scripts/publish-update.sh <preview|production> \"<mesaj>\"" >&2
  exit 1
fi

if [[ "${2:-}" == "--message" || "${2:-}" == "-m" ]]; then
  MESSAGE="${3:-}"
else
  MESSAGE="${2:-}"
fi

if [[ -z "${MESSAGE// }" ]]; then
  echo "Hata: Guncelleme mesaji zorunludur." >&2
  echo "Kullanim: bash mobile/scripts/publish-update.sh <preview|production> \"<mesaj>\"" >&2
  exit 1
fi

cd "$MOBILE_DIR"

export EXPO_NO_DOTENV=1
export EXPO_PUBLIC_API_BASE_URL="https://habitpaw.harmony.engineer/api"
export NODE_OPTIONS="${NODE_OPTIONS:+${NODE_OPTIONS} }--no-network-family-autoselection --dns-result-order=ipv4first"

echo "[1/2] APK/AAB runtime (appVersion) icin '$CHANNEL' kanalina guncelleme yayinlaniyor..."
npx -y eas-cli@28.2.0 update \
  --channel "$CHANNEL" \
  --environment "$CHANNEL" \
  --platform all \
  --message "$MESSAGE" \
  --non-interactive

echo "[2/2] Expo Go runtime icin '$CHANNEL' kanalina guncelleme yayinlaniyor..."
HABITPAW_EXPO_GO_UPDATE=1 npx -y eas-cli@28.2.0 update \
  --channel "$CHANNEL" \
  --environment "$CHANNEL" \
  --platform all \
  --message "${MESSAGE} (Expo Go)" \
  --non-interactive
