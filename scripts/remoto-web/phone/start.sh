#!/data/data/com.termux/files/usr/bin/bash
# Modo celular (Termux): servidor local + app WebView com proxy global.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
APP="com.gestaobem.hy300remoto"
ACTIVITY="$APP/.MainActivity"
PORT="${HY300_WEB_PORT:-18770}"
PROXY="127.0.0.1:$PORT"
ADB="${ADB:-adb}"
STATE_DIR="${XDG_RUNTIME_DIR:-$HOME/.cache}"
PIDFILE="$STATE_DIR/hy300-remoto-web.pid"
SERFILE="$STATE_DIR/hy300-remoto-web.serial"
LOGFILE="$STATE_DIR/hy300-remoto-web.log"
mkdir -p "$STATE_DIR"

find_device() {
  local serial
  for serial in $("$ADB" devices | awk 'NR>1 && $2=="device" {print $1}'); do
    if "$ADB" -s "$serial" shell pm path "$APP" 2>/dev/null | grep -q '^package:'; then
      printf '%s\n' "$serial"
      return 0
    fi
  done
  return 1
}

SERIAL="${ADB_SERIAL:-}"
if [ -z "$SERIAL" ]; then
  SERIAL="$(find_device || true)"
fi
if [ -z "$SERIAL" ]; then
  "$ADB" connect 127.0.0.1:5555 >/dev/null 2>&1 || true
  SERIAL="$(find_device || true)"
fi
if [ -z "$SERIAL" ]; then
  echo "HY300 remoto: nenhum device adb com $APP; esperado um device em 'adb devices'" >&2
  exit 1
fi
ADB_DEV=("$ADB" -s "$SERIAL")
echo "$SERIAL" > "$SERFILE"

cleanup_failure() {
  "${ADB_DEV[@]}" shell settings put global http_proxy :0 >/dev/null 2>&1 || true
  if [ -f "$PIDFILE" ]; then
    kill "$(cat "$PIDFILE")" 2>/dev/null || true
    rm -f "$PIDFILE"
  fi
  rm -f "$SERFILE"
}
trap cleanup_failure ERR

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  echo "HY300 remoto: servidor já rodando em $PROXY (pid $(cat "$PIDFILE"))"
else
  nohup node "$ROOT/scripts/remoto-web/start.mjs" --bind 127.0.0.1 --port "$PORT" >"$LOGFILE" 2>&1 &
  echo $! > "$PIDFILE"
  ready=0
  for _ in {1..30}; do
    if curl -fsS -m 1 "http://127.0.0.1:$PORT/" >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 0.2
  done
  if [ "$ready" != 1 ]; then
    echo "HY300 remoto: servidor não subiu; veja $LOGFILE" >&2
    tail -20 "$LOGFILE" >&2 || true
    cleanup_failure
    exit 1
  fi
fi

"${ADB_DEV[@]}" shell settings put global http_proxy :0 >/dev/null 2>&1 || true
"${ADB_DEV[@]}" shell am force-stop "$APP" >/dev/null 2>&1 || true
"${ADB_DEV[@]}" shell am start -n "$ACTIVITY" >/dev/null 2>&1
sleep 1.5
"${ADB_DEV[@]}" shell settings put global http_proxy "$PROXY" >/dev/null
sleep 0.7
"${ADB_DEV[@]}" shell am start -n "$ACTIVITY" -f 0x10008000 >/dev/null 2>&1
trap - ERR
echo "HY300 remoto: servidor em $PROXY (pid $(cat "$PIDFILE")); proxy global ligado"
