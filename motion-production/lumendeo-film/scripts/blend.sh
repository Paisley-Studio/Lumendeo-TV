#!/bin/sh
# Run a Blender shot script, print only what matters, and fail loudly on script errors.
# Usage: scripts/blend.sh blender/scene1.py 1A 960x540 40,70
here="$(cd "$(dirname "$0")/.." && pwd)"; script="$1"; shift; st="$(mktemp)"
{ "$here/.tools/blender/blender.exe" -b --python-exit-code 1 -P "$here/$script" -- "$@" 2>&1; echo $? > "$st"; } \
  | sed -u 's/\r//' | grep --line-buffered -E '^LAP|^NOTE|NO SHAPE|Error|Traceback|  File "|^Time:'
code=$(cat "$st"); rm -f "$st"; [ "$code" = 0 ] || echo "BLENDER FAILED ($code)"; exit "$code"
