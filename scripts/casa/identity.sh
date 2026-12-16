#!/usr/bin/env bash
# Rotula um HY300 (hostname / BT / AirPlay) e, só no #2, muda o IR.
# HY300_ADB_HOST e HY300_CASA_UNIT=1|2 obrigatórios.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PLAN="$ROOT/plan.mjs"
FORCE_ARGS=()
for arg in "$@"; do
  if [ "$arg" = "--force" ]; then
    FORCE_ARGS+=(--force)
  fi
done

if [ -z "${HY300_ADB_HOST:-}" ]; then
  echo "HY300_ADB_HOST vazio, esperado IP:3268" >&2
  exit 1
fi
if [ -z "${HY300_CASA_UNIT:-}" ]; then
  echo "HY300_CASA_UNIT vazio, esperado 1 ou 2" >&2
  exit 1
fi
# shellcheck source=../dnssink/host.sh
source "$ROOT/../dnssink/host.sh"

json_get() {
  node -e 'const d=JSON.parse(process.argv[1]); process.stdout.write(String(d[process.argv[2]]??""))' "$1" "$2"
}

adb_hy root >/dev/null
adb_hy wait-for-device

serial=$(adb_hy shell getprop ro.serialno | tr -d '\r')
if [ ${#FORCE_ARGS[@]} -gt 0 ]; then
  node "$PLAN" check-unit --unit "$HY300_CASA_UNIT" --serial "$serial" "${FORCE_ARGS[@]}"
else
  node "$PLAN" check-unit --unit "$HY300_CASA_UNIT" --serial "$serial"
fi

id=$(node "$PLAN" identity --unit "$HY300_CASA_UNIT")
hostname=$(json_get "$id" hostname)
bluetooth=$(json_get "$id" bluetooth)
airplay=$(json_get "$id" airplay)
device_name=$(json_get "$id" deviceName)
mute_ir=$(json_get "$id" muteIr)

adb_hy shell setprop persist.sys.hostname "$hostname"
adb_hy shell setprop net.hostname "$hostname"
adb_hy shell setprop persist.sys.txcz.devicename "$device_name"
adb_hy shell settings put global device_name "$device_name"
adb_hy shell settings put secure bluetooth_name "$bluetooth"
adb_hy shell hostname "$hostname" >/dev/null 2>&1 || true

prefs=/data/data/com.bozee.usbdisplay/shared_prefs/AnDisplay_preferences.xml
tmp=$(mktemp)
tmp_out=$(mktemp)
trap 'rm -f "$tmp" "$tmp_out"' EXIT
adb_hy pull "$prefs" "$tmp" >/dev/null
node "$PLAN" patch-airplay --name "$airplay" <"$tmp" >"$tmp_out"
adb_hy push "$tmp_out" "$prefs" >/dev/null
uid=$(adb_hy shell stat -c %u /data/data/com.bozee.usbdisplay | tr -d '\r')
adb_hy shell "chown ${uid}:${uid} $prefs && chmod 660 $prefs"

adb_hy shell stop mdnsd >/dev/null 2>&1 || true
adb_hy shell start mdnsd >/dev/null 2>&1 || true
adb_hy shell am stopservice com.bozee.usbdisplay/.USBDisplayService >/dev/null 2>&1 || true
adb_hy shell am startservice -n com.bozee.usbdisplay/.USBDisplayService >/dev/null 2>&1 || true

if [ "$mute_ir" = "true" ]; then
  node "$PLAN" ir-mute-script >"$tmp"
  adb_hy push "$tmp" /data/local/ir-mute.sh >/dev/null
  adb_hy shell chmod 755 /data/local/ir-mute.sh
  adb_hy remount >/dev/null
  node "$PLAN" ir-mute-rc >"$tmp_out"
  adb_hy push "$tmp_out" /system/etc/init/ir-mute.rc >/dev/null
  adb_hy shell chmod 644 /system/etc/init/ir-mute.rc
  adb_hy shell sh /data/local/ir-mute.sh
fi

echo "identidade $HY300_ADB_HOST hostname=$hostname bluetooth=$bluetooth airplay=$airplay muteIr=$mute_ir"
