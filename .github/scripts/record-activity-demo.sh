#!/usr/bin/env bash
set -euo pipefail

capture=$1
shift
output=${ACTIVITY_DEMO_DIR:?}
[[ $capture == stop || $capture == custody ]]
mkdir -p "$output"
date +%s%3N > "$output/$capture.started"
ffmpeg -nostdin -hide_banner -loglevel error -y -f x11grab -draw_mouse 0 \
  -video_size 1280x920 -framerate 15 -i "${DISPLAY:?}" \
  -an -c:v libx264 -preset ultrafast -threads 2 -crf 23 -pix_fmt yuv420p \
  "$output/$capture.mp4" &
recorder=$!

finish() {
  kill -INT "$recorder" 2>/dev/null || true
  wait "$recorder" || true
  chmod a+r "$output/$capture."*
}
trap finish EXIT
sleep 0.4
kill -0 "$recorder"
"$@"
