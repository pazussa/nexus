#!/usr/bin/env bash
set -euo pipefail

DEVICE="${1:-${ADB_DEVICE:-192.198.20.45:46539}}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APK_PATH="$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
PACKAGE_NAME="com.nexusforge.mobile"
ADB_BIN="${ADB_BIN:-}"
ADB_CONNECT_TIMEOUT="${ADB_CONNECT_TIMEOUT:-12}"

if [[ -z "$ADB_BIN" ]]; then
  if command -v adb >/dev/null 2>&1; then
    ADB_BIN="$(command -v adb)"
  elif [[ -x "$HOME/Android/Sdk/platform-tools/adb" ]]; then
    ADB_BIN="$HOME/Android/Sdk/platform-tools/adb"
  fi
fi

if [[ -z "$ADB_BIN" ]] || [[ ! -x "$ADB_BIN" ]]; then
  echo "Error: adb no está instalado o no está en PATH (ni en $HOME/Android/Sdk/platform-tools/adb)."
  exit 1
fi

cd "$ROOT_DIR"

echo "[1/5] Build web"
npm run build

echo "[2/5] Sync Android"
if npx cap sync android; then
  echo "Sync con Capacitor completado."
else
  echo "Capacitor sync falló (probablemente por versión de Node). Aplicando sync manual de assets."
  rm -rf "$ROOT_DIR/android/app/src/main/assets/public"
  mkdir -p "$ROOT_DIR/android/app/src/main/assets/public"
  cp -a "$ROOT_DIR/dist/." "$ROOT_DIR/android/app/src/main/assets/public/"
fi

echo "[3/5] Compilar APK debug"
(
  cd android
  ./gradlew assembleDebug
)

if [[ ! -f "$APK_PATH" ]]; then
  echo "Error: no se encontró el APK en $APK_PATH"
  exit 1
fi

echo "[4/5] Conectando con $DEVICE"
if command -v timeout >/dev/null 2>&1; then
  timeout "${ADB_CONNECT_TIMEOUT}s" "$ADB_BIN" connect "$DEVICE" || true
else
  "$ADB_BIN" connect "$DEVICE" || true
fi

TARGET_SERIAL="$DEVICE"
if ! "$ADB_BIN" devices | awk 'NR > 1 && $2 == "device" { print $1 }' | grep -qx "$DEVICE"; then
  FALLBACK_SERIAL="$("$ADB_BIN" devices | awk 'NR > 1 && $2 == "device" { print $1; exit }')"
  if [[ -z "$FALLBACK_SERIAL" ]]; then
    echo "Error: no se pudo conectar con $DEVICE y no hay otro dispositivo ADB disponible."
    "$ADB_BIN" devices
    exit 1
  fi
  TARGET_SERIAL="$FALLBACK_SERIAL"
  echo "Aviso: no aparece $DEVICE en adb devices, usando $TARGET_SERIAL."
fi

if [[ -z "$TARGET_SERIAL" ]]; then
  echo "Error: no se detectó ningún dispositivo ADB."
  exit 1
fi

echo "[5/5] Instalando APK"
"$ADB_BIN" -s "$TARGET_SERIAL" install -r "$APK_PATH"

echo "Instalación completada en $TARGET_SERIAL"
echo "Para abrir la app manualmente usa: adb -s $TARGET_SERIAL shell monkey -p $PACKAGE_NAME -c android.intent.category.LAUNCHER 1"
