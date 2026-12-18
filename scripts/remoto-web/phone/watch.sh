#!/data/data/com.termux/files/usr/bin/bash
# O WebView precisa recriar a activity para usar o proxy. Só faça isso quando
# o usuário estiver com o controle na frente; o Android pode manter ou criar
# o processo em segundo plano (inclusive por previsão de uso da Samsung).
set -uo pipefail

APP="com.gestaobem.hy300remoto"
ACTIVITY="$APP/.MainActivity"
PORT="${HY300_WEB_PORT:-18770}"
PROXY="127.0.0.1:$PORT"
ADB="${ADB:-adb}"
SERIAL="${1:?uso: watch.sh <serial-adb>}"
ADB_DEV=("$ADB" -s "$SERIAL")
ACTIVE=0

foreground_activity() {
  "${ADB_DEV[@]}" shell dumpsys activity activities 2>/dev/null |
    awk '/mResumedActivity:.*ActivityRecord/ {resumed=$0} /topResumedActivity:.*ActivityRecord/ {top=$0} END {print (top ? top : resumed)}'
}

set_proxy() {
  "${ADB_DEV[@]}" shell settings put global http_proxy "$1" >/dev/null 2>&1 || true
}

activate_proxy() {
  set_proxy "$PROXY"
  sleep 0.5
  local foreground
  if foreground="$(foreground_activity)" && [[ "$foreground" == *"$ACTIVITY "* ]]; then
    "${ADB_DEV[@]}" shell am start -n "$ACTIVITY" -f 0x10008000 >/dev/null 2>&1 || true
  else
    set_proxy :0
    ACTIVE=0
  fi
}

while true; do
  if foreground="$(foreground_activity)" && [ -n "$foreground" ]; then
    if [[ "$foreground" == *"$ACTIVITY "* ]]; then
      if [ "$ACTIVE" = 0 ]; then
        ACTIVE=1
        activate_proxy
      fi
    elif [ "$ACTIVE" = 1 ]; then
      set_proxy :0
      ACTIVE=0
    fi
  fi
  sleep 0.5
done
