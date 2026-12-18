#!/usr/bin/env bash
# Gera scripts/remoto-web/audio/hy300-audio.jar (classes.dex) para rodar via app_process no HY300.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ANDROID_JAR="${ANDROID_JAR:-$HERE/../../../../hy300-remoto-kotlin/.tools/android-34.jar}"
if [ ! -f "$ANDROID_JAR" ]; then
  echo "android.jar não encontrado em $ANDROID_JAR; defina ANDROID_JAR" >&2
  exit 1
fi
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
javac -source 8 -target 8 -classpath "$ANDROID_JAR" -d "$WORK/classes" "$HERE/AudioCapture.java"
d8 --lib "$ANDROID_JAR" --min-api 24 --output "$WORK" "$WORK/classes/AudioCapture.class"
jar --create --file "$HERE/hy300-audio.jar" -C "$WORK" classes.dex
echo "jar: $HERE/hy300-audio.jar ($(stat -c%s "$HERE/hy300-audio.jar") bytes)"
