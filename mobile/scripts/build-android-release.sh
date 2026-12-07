#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -z "${API_URL:-}" ]]; then
  echo "Hata: API_URL ortam degiskeni zorunludur." >&2
  echo "Kullanim: API_URL=https://habitpaw.harmony.engineer/api bash mobile/scripts/build-android-release.sh" >&2
  exit 1
fi

ALLOW_CLEARTEXT="${HABITPAW_ALLOW_CLEARTEXT:-0}"
if [[ "$ALLOW_CLEARTEXT" == "1" ]]; then
  BUILD_FLAVOR="localtest"
  DEFAULT_UPDATE_CHANNEL="localtest"
  if [[ "$API_URL" != https://* && "$API_URL" != http://* ]]; then
    echo "Hata: API_URL https:// veya http:// ile baslamalidir." >&2
    exit 1
  fi
else
  BUILD_FLAVOR="prod"
  DEFAULT_UPDATE_CHANNEL="production"
  if [[ "$API_URL" != https://* ]]; then
    echo "Hata: Normal derlemede API_URL https:// ile baslamalidir (yerel test icin HABITPAW_ALLOW_CLEARTEXT=1 kullanin)." >&2
    exit 1
  fi
fi

UPDATE_CHANNEL="${UPDATE_CHANNEL:-$DEFAULT_UPDATE_CHANNEL}"

if [[ -n "${HABITPAW_JAVA_HOME:-}" ]]; then
  JAVA_HOME="$HABITPAW_JAVA_HOME"
else
  shopt -s nullglob
  jdk_matches=("$HOME"/.local/share/jdks/jdk-17*)
  shopt -u nullglob
  if [[ ${#jdk_matches[@]} -eq 0 ]]; then
    echo "Hata: JDK 17 bulunamadi (~/.local/share/jdks/jdk-17* veya HABITPAW_JAVA_HOME)." >&2
    exit 1
  fi
  JAVA_HOME="${jdk_matches[0]}"
fi

if [[ ! -x "$JAVA_HOME/bin/java" || ! -x "$JAVA_HOME/bin/keytool" ]]; then
  echo "Hata: Gecerli bir JDK 17 kurulumu bulunamadi: $JAVA_HOME" >&2
  exit 1
fi

export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"

KEYSTORE_DIR="${HABITPAW_KEYSTORE_DIR:-$HOME/.habitpaw-release}"
KEYSTORE_FILE="$KEYSTORE_DIR/upload.jks"
KEYSTORE_PROPS="$KEYSTORE_DIR/keystore.properties"
KEY_ALIAS="upload"

mkdir -p "$KEYSTORE_DIR"
chmod 700 "$KEYSTORE_DIR"

if [[ ! -f "$KEYSTORE_FILE" ]]; then
  echo "Imza anahtari bulunamadi, yeni upload keystore olusturuluyor: $KEYSTORE_FILE"
  STORE_PASS="$(openssl rand -base64 24 | tr -d '\n')"
  KEY_PASS="$STORE_PASS"

  (
    umask 077
    "$JAVA_HOME/bin/keytool" -genkeypair \
      -keystore "$KEYSTORE_FILE" \
      -alias "$KEY_ALIAS" \
      -keyalg RSA \
      -keysize 4096 \
      -validity 10000 \
      -storepass "$STORE_PASS" \
      -keypass "$KEY_PASS" \
      -dname "CN=HabitPaw, OU=Mobile, O=HabitPaw, L=Istanbul, S=Istanbul, C=TR"

    cat > "$KEYSTORE_PROPS" <<EOF
storeFile=$KEYSTORE_FILE
keyAlias=$KEY_ALIAS
storePassword=$STORE_PASS
keyPassword=$KEY_PASS
EOF
  )
  chmod 600 "$KEYSTORE_FILE" "$KEYSTORE_PROPS"
else
  echo "Mevcut imza anahtari yeniden kullaniliyor: $KEYSTORE_FILE"
  if [[ ! -f "$KEYSTORE_PROPS" ]]; then
    echo "Hata: Keystore mevcut ama keystore.properties bulunamadi: $KEYSTORE_PROPS" >&2
    exit 1
  fi
  chmod 600 "$KEYSTORE_FILE" "$KEYSTORE_PROPS"

  STORE_PASS=""
  KEY_PASS=""
  while IFS='=' read -r k v; do
    case "$k" in
      storePassword) STORE_PASS="$v" ;;
      keyPassword) KEY_PASS="$v" ;;
      keyAlias) [[ -n "$v" ]] && KEY_ALIAS="$v" ;;
    esac
  done < "$KEYSTORE_PROPS"

  if [[ -z "$STORE_PASS" || -z "$KEY_PASS" ]]; then
    echo "Hata: keystore.properties icinden parolalar okunamadi." >&2
    exit 1
  fi
fi

APP_VERSION="$(node -e "const c = require('$MOBILE_DIR/app.json'); console.log(c.expo.version);")"
VERSION_CODE="$(node -e "const c = require('$MOBILE_DIR/app.json'); console.log(c.expo.android.versionCode);")"

ABI_TARGET="${ABI:-}"
ABI_SUFFIX=""
GRADLE_TASKS=(assembleRelease bundleRelease)
GRADLE_ARCH_ARGS=()
if [[ -n "$ABI_TARGET" ]]; then
  if [[ "$ABI_TARGET" == "arm64-v8a" ]]; then
    ABI_SUFFIX="-arm64"
  else
    ABI_SUFFIX="-${ABI_TARGET}"
  fi
  GRADLE_TASKS=(assembleRelease)
  GRADLE_ARCH_ARGS=("-PreactNativeArchitectures=${ABI_TARGET}")
fi

echo "Derleme basliyor: version=$APP_VERSION versionCode=$VERSION_CODE flavor=$BUILD_FLAVOR channel=$UPDATE_CHANNEL abi=${ABI_TARGET:-all} API_URL=$API_URL"

cd "$MOBILE_DIR"
export EXPO_PUBLIC_API_BASE_URL="$API_URL"
export HABITPAW_UPDATE_CHANNEL="$UPDATE_CHANNEL"
export NODE_ENV=production

PKG_JSON="$MOBILE_DIR/package.json"
PKG_BACKUP="$(mktemp)"
cleanup_pkg() {
  if [[ -n "${PKG_BACKUP:-}" && -f "$PKG_BACKUP" ]]; then
    cp "$PKG_BACKUP" "$PKG_JSON"
    rm -f "$PKG_BACKUP"
  fi
}
trap cleanup_pkg EXIT
cp "$PKG_JSON" "$PKG_BACKUP"

CI=1 npx expo prebuild --platform android --clean --no-install

cp "$PKG_BACKUP" "$PKG_JSON"
rm -f "$PKG_BACKUP"
PKG_BACKUP=""

cd "$MOBILE_DIR/android"
./gradlew "${GRADLE_TASKS[@]}" \
  ${GRADLE_ARCH_ARGS[@]+"${GRADLE_ARCH_ARGS[@]}"} \
  "-Pandroid.injected.signing.store.file=$KEYSTORE_FILE" \
  "-Pandroid.injected.signing.store.password=$STORE_PASS" \
  "-Pandroid.injected.signing.key.alias=$KEY_ALIAS" \
  "-Pandroid.injected.signing.key.password=$KEY_PASS"

unset STORE_PASS KEY_PASS

OUTPUT_DIR="$MOBILE_DIR/build-output"
mkdir -p "$OUTPUT_DIR"

APK_SRC="$MOBILE_DIR/android/app/build/outputs/apk/release/app-release.apk"
AAB_SRC="$MOBILE_DIR/android/app/build/outputs/bundle/release/app-release.aab"

BASE_NAME="habitpaw-${APP_VERSION}-${VERSION_CODE}-${BUILD_FLAVOR}${ABI_SUFFIX}"
APK_DEST="$OUTPUT_DIR/${BASE_NAME}.apk"

cp "$APK_SRC" "$APK_DEST"

echo "Ciktilar hazir:"
if [[ -z "$ABI_TARGET" ]]; then
  AAB_DEST="$OUTPUT_DIR/${BASE_NAME}.aab"
  cp "$AAB_SRC" "$AAB_DEST"
  sha256sum "$APK_DEST" "$AAB_DEST"
  ls -lh "$APK_DEST" "$AAB_DEST"
  stat -c '%s %n' "$APK_DEST" "$AAB_DEST"
else
  sha256sum "$APK_DEST"
  ls -lh "$APK_DEST"
  stat -c '%s %n' "$APK_DEST"
fi
