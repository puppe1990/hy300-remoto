#!/usr/bin/env bash
# Puxa a Casa viva do HY300 #1 para o staging local (fora do git).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=../dnssink/host.sh
source "$ROOT/../dnssink/host.sh"
BUNDLE="${HY300_CASA_BUNDLE:-$HOME/.local/share/hy300-casa}"
PLAN="$ROOT/plan.mjs"

adb_hy root >/dev/null
adb_hy wait-for-device

mkdir -p "$BUNDLE/overlay" "$BUNDLE/dnssink" "$BUNDLE/apks" "$BUNDLE/secrets"
chmod 700 "$BUNDLE/secrets"

adb_hy shell getprop ro.build.fingerprint | tr -d '\r' >"$BUNDLE/fingerprint.txt"
adb_hy pull /system/etc/init/dnssink.rc "$BUNDLE/overlay/dnssink.rc" >/dev/null
adb_hy pull /system/media/bootanimation.zip "$BUNDLE/overlay/bootanimation.zip" >/dev/null
adb_hy pull /vendor/lib/hw/audio.primary.rk30board.so \
  "$BUNDLE/overlay/audio.primary.rk30board.so" >/dev/null

adb_hy pull /data/local/dnssink/start.sh "$BUNDLE/dnssink/start.sh" >/dev/null
adb_hy pull /data/local/dnssink/hosts "$BUNDLE/dnssink/hosts" >/dev/null
adb_hy pull /data/local/dnssink/whitelist.txt "$BUNDLE/dnssink/whitelist.txt" >/dev/null

openflix=$(adb_hy shell pm path com.lifetv.app | tr -d '\r' | awk -F: 'NR==1{print $2}')
smarttube=$(adb_hy shell pm path org.smarttube.stable | tr -d '\r' | awk -F: 'NR==1{print $2}')
if [ -z "$openflix" ] || [ -z "$smarttube" ]; then
  echo "pm path vazio, esperado com.lifetv.app e org.smarttube.stable no $HY300_ADB_HOST" >&2
  exit 1
fi
adb_hy pull "$openflix" "$BUNDLE/apks/openflix.apk" >/dev/null
adb_hy pull "$smarttube" "$BUNDLE/apks/smarttube.apk" >/dev/null

adb_hy exec-out cat /data/data/com.lifetv.app/files/house.json >"$BUNDLE/secrets/house.json"
chmod 600 "$BUNDLE/secrets/house.json"
if [ ! -s "$BUNDLE/secrets/house.json" ]; then
  echo "house.json vazio, esperado /data/data/com.lifetv.app/files/house.json no $HY300_ADB_HOST" >&2
  exit 1
fi

node "$PLAN" check-bundle "$BUNDLE"
echo "Casa puxada para $BUNDLE (house.json 0600, fora do git)"
