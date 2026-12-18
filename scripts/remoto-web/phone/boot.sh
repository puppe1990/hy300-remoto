#!/data/data/com.termux/files/usr/bin/bash
# Boot: sobe servidor + watcher sem abrir o app; o watcher liga o proxy quando o app abrir.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
for _ in {1..15}; do
  if "$SCRIPT_DIR/start.sh" --no-open >/dev/null 2>&1; then
    exit 0
  fi
  sleep 2
done
exit 1
