#!/data/data/com.termux/files/usr/bin/bash
# Ao abrir o app (PID novo), liga o proxy global e recria a activity: o WebView
# ignora o proxy só quando o processo nasce. Ao fechar o app, limpa o proxy.
set -uo pipefail

APP="com.gestaobem.hy300remoto"
ACTIVITY="$APP/.MainActivity"
PORT="${HY300_WEB_PORT:-18770}"
PROXY="127.0.0.1:$PORT"
ADB="${ADB:-adb}"
SERIAL="${1:?uso: watch.sh <serial-adb>}"
ADB_DEV=("$ADB" -s "$SERIAL")
LAST_PID=""
LAST_TRIGGER=-999

app_pid() {
  "${ADB_DEV[@]}" shell pidof "$APP" 2>/dev/null | tr -d '\r' | awk '{print $1}' || true
}

set_proxy() {
  "${ADB_DEV[@]}" shell settings put global http_proxy "$1" >/dev/null 2>&1 || true
}

reload_app() {
  set_proxy :0
  sleep 0.15
  set_proxy "$PROXY"
  sleep 0.5
  "${ADB_DEV[@]}" shell am start -n "$ACTIVITY" -f 0x10008000 >/dev/null 2>&1 || true
  sleep 0.4
  LAST_PID="$(app_pid)"
  LAST_TRIGGER=$SECONDS
}

while true; do
  PID="$(app_pid)"
  if [ -z "$PID" ]; then
    if [ -n "$LAST_PID" ]; then
      set_proxy :0
    fi
    LAST_PID=""
  elif [ "$PID" != "$LAST_PID" ] && [ $((SECONDS - LAST_TRIGGER)) -ge 4 ]; then
    sleep 0.6
    PID="$(app_pid)"
    if [ -n "$PID" ] && [ "$PID" != "$LAST_PID" ]; then
      reload_app
    fi
  fi
  sleep 0.5
done
