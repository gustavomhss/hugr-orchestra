#!/usr/bin/env bash
set -euo pipefail

# The outer X display belongs to the QA driver. Only the normal user-owned
# Wayland socket is made available to the packaged Desktop.
case_name="$1"
workspace="$PWD"
runtime="$(mktemp -d /run/orchestra-qa-display.XXXXXX)"
chmod 0755 "$runtime"
mkdir -m 0700 "$runtime/admin"
socket="$runtime/wayland.sock"
desktop="$QA_PACKAGE/linux-unpacked/ai.hugr.orchestra.beta"

XDG_RUNTIME_DIR="$runtime/admin"   weston --backend=x11 --renderer=pixman --fullscreen --no-config --idle-time=0     --width=1600 --height=1100 --socket="$socket"     >"$QA_EVIDENCE/weston.log" 2>&1 &
display_pid=$!
trap 'kill "$display_pid" "$window_manager_pid" 2>/dev/null || true' EXIT

for attempt in {1..80}; do
  if [ -S "$socket" ]; then break; fi
  if ! kill -0 "$display_pid" 2>/dev/null; then
    cat "$QA_EVIDENCE/weston.log"
    exit 1
  fi
  sleep 0.15
done
if [ ! -S "$socket" ]; then
  cat "$QA_EVIDENCE/weston.log"
  exit 1
fi
chown "$QA_RUNNER_UID:$QA_RUNNER_GID" "$socket"
chmod 0600 "$socket"
weston_window="$(timeout 15s xdotool search --onlyvisible --sync --class "^Weston Compositor$" | head -1)" || true
if [ -n "$weston_window" ]; then
  xdotool windowactivate --sync "$weston_window" 2>/dev/null || xdotool windowfocus --sync "$weston_window"
fi

env CI=true python3 "$workspace/.github/provisioned-qa/custody-launcher.py"   "$QA_TOKEN" "$QA_RUNNER_UID" "$QA_RUNNER_GID" "$socket" "$desktop"   >"$QA_EVIDENCE/desktop-launch.log" 2>&1 &
app_pid=$!
trap 'kill "$app_pid" "$display_pid" "$window_manager_pid" 2>/dev/null || true' EXIT

python3 -u "$workspace/.github/provisioned-qa/drive.py" "$case_name"
