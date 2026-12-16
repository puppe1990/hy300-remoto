#!/usr/bin/env bash
# Aplica o bundle da Casa num HY300 que não é o #1.
# HY300_ADB_HOST obrigatório (ex. 192.168.15.8:3268). --force só no #1 de propósito.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
BUNDLE="${HY300_CASA_BUNDLE:-$HOME/.local/share/hy300-casa}"
PLAN="$ROOT/plan.mjs"
FORCE_ARGS=()
for arg in "$@"; do
  if [ "$arg" = "--force" ]; then
    FORCE_ARGS+=(--force)
  fi
done

if [ -z "${HY300_ADB_HOST:-}" ]; then
  echo "HY300_ADB_HOST vazio, esperado IP:3268 do segundo projetor" >&2
  exit 1
fi
# shellcheck source=../dnssink/host.sh
source "$ROOT/../dnssink/host.sh"

json_get() {
  node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(String(d[process.argv[2]]??""))' "$1" "$2"
}

require_bundle() {
  node "$PLAN" check-bundle "$BUNDLE"
}

push_overlay() {
  adb_hy push "$BUNDLE/overlay/dnssink.rc" /system/etc/init/dnssink.rc >/dev/null
  adb_hy shell chmod 644 /system/etc/init/dnssink.rc
  adb_hy push "$BUNDLE/overlay/bootanimation.zip" /system/media/bootanimation.zip >/dev/null
  adb_hy shell chmod 644 /system/media/bootanimation.zip
  if [ "$1" = "true" ]; then
    adb_hy push "$BUNDLE/overlay/audio.primary.rk30board.so" \
      /vendor/lib/hw/audio.primary.rk30board.so >/dev/null
    adb_hy shell chmod 644 /vendor/lib/hw/audio.primary.rk30board.so
  else
    echo "fingerprint diferente do #1, .so de áudio ficou de fora"
  fi
}

push_dnssink() {
  adb_hy shell mkdir -p /data/local/dnssink
  adb_hy push "$BUNDLE/dnssink/start.sh" /data/local/dnssink/start.sh >/dev/null
  adb_hy push "$BUNDLE/dnssink/hosts" /data/local/dnssink/hosts >/dev/null
  adb_hy push "$BUNDLE/dnssink/whitelist.txt" /data/local/dnssink/whitelist.txt >/dev/null
  adb_hy shell chmod 755 /data/local/dnssink/start.sh
  adb_hy shell chmod 666 /data/local/dnssink/hosts /data/local/dnssink/whitelist.txt
  adb_hy shell "busybox setsid /system/bin/sh /data/local/dnssink/start.sh </dev/null >/data/local/dnssink/start.log 2>&1 &"
}

set_persist() {
  adb_hy shell setprop persist.sys.txcz.nfmouse 0
  adb_hy shell setprop persist.sys.locale pt-BR
  adb_hy shell setprop persist.sys.timezone America/Sao_Paulo
  adb_hy shell settings put global auto_time_zone 0
  adb_hy shell settings put system screen_off_timeout 900000
  adb_hy shell settings put global stay_on_while_plugged_in 1
  adb_hy shell settings put secure screensaver_enabled 0
}

apply_identity() {
  HY300_CASA_UNIT=2
  export HY300_CASA_UNIT
  if [ ${#FORCE_ARGS[@]} -gt 0 ]; then
    "$ROOT/identity.sh" --force
  else
    "$ROOT/identity.sh"
  fi
}

disable_bloat() {
  local decided=$1
  node -e 'JSON.parse(process.argv[1]).disable.forEach((p)=>console.log(p))' "$decided" |
    while IFS= read -r pkg; do
      adb_hy shell pm disable-user --user 0 "$pkg" >/dev/null 2>&1 || true
    done
  node -e 'JSON.parse(process.argv[1]).uninstall.forEach((p)=>console.log(p))' "$decided" |
    while IFS= read -r pkg; do
      adb_hy uninstall "$pkg" >/dev/null 2>&1 || true
    done
}

install_apps() {
  adb_hy install -r --streaming --no-incremental "$BUNDLE/apks/openflix.apk"
  adb_hy install -r --streaming --no-incremental "$BUNDLE/apks/smarttube.apk"
  adb_hy shell mkdir -p /data/data/com.lifetv.app/files
  adb_hy push "$BUNDLE/secrets/house.json" /data/local/tmp/house-casa.json >/dev/null
  local uid
  uid=$(adb_hy shell stat -c %u /data/data/com.lifetv.app | tr -d '\r')
  adb_hy shell "cp /data/local/tmp/house-casa.json /data/data/com.lifetv.app/files/house.json && chown ${uid}:${uid} /data/data/com.lifetv.app/files/house.json && chmod 600 /data/data/com.lifetv.app/files/house.json && rm /data/local/tmp/house-casa.json"
  adb_hy shell cmd package set-home-activity com.lifetv.app/.CasaActivity
}

restart_audio() {
  adb_hy shell stop audioserver || true
  adb_hy shell stop vendor.audio-hal || true
  adb_hy shell start vendor.audio-hal || true
  adb_hy shell start audioserver || true
}

require_bundle
adb_hy root >/dev/null
adb_hy wait-for-device

serial=$(adb_hy shell getprop ro.serialno | tr -d '\r')
fingerprint=$(adb_hy shell getprop ro.build.fingerprint | tr -d '\r')
if [ ${#FORCE_ARGS[@]} -gt 0 ]; then
  decided=$(node "$PLAN" decide --serial "$serial" --fingerprint "$fingerprint" "${FORCE_ARGS[@]}")
else
  decided=$(node "$PLAN" decide --serial "$serial" --fingerprint "$fingerprint")
fi
hostname=$(json_get "$decided" hostname)
push_audio=$(json_get "$decided" pushAudio)
mute_ir=$(json_get "$decided" muteIr)

adb_hy remount >/dev/null

push_overlay "$push_audio"
push_dnssink
set_persist
disable_bloat "$decided"
install_apps
apply_identity
if [ "$push_audio" = "true" ]; then
  restart_audio
fi
adb_hy shell am restart >/dev/null || true
sleep 8
adb_hy wait-for-device
echo "Casa aplicada em $HY300_ADB_HOST hostname=$hostname audio=$push_audio muteIr=$mute_ir"
