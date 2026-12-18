#!/data/data/com.termux/files/usr/bin/bash
# Desliga o modo celular: limpa proxy global e mata watcher + servidor.
set -euo pipefail

APP="com.gestaobem.hy300remoto"
ADB="${ADB:-adb}"
STATE_DIR="${XDG_RUNTIME_DIR:-$HOME/.cache}"
PIDFILE="$STATE_DIR/hy300-remoto-web.pid"
WATCHFILE="$STATE_DIR/hy300-remoto-watch.pid"
SERFILE="$STATE_DIR/hy300-remoto-web.serial"

if [ -f "$SERFILE" ]; then
  SERIAL="$(cat "$SERFILE")"
  "$ADB" -s "$SERIAL" shell settings put global http_proxy :0 >/dev/null 2>&1 || true
  "$ADB" -s "$SERIAL" shell am force-stop "$APP" >/dev/null 2>&1 || true
  rm -f "$SERFILE"
fi
if [ -f "$WATCHFILE" ]; then
  kill "$(cat "$WATCHFILE")" 2>/dev/null || true
  rm -f "$WATCHFILE"
fi
if [ -f "$PIDFILE" ]; then
  kill "$(cat "$PIDFILE")" 2>/dev/null || true
  rm -f "$PIDFILE"
fi
echo "HY300 remoto: parado; proxy global limpo"
