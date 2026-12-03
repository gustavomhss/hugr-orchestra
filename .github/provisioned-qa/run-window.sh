#!/usr/bin/env bash
set -euo pipefail

case_name="$1"
workspace="$PWD"
runtime="$(mktemp -d /run/orchestra-qa-display.XXXXXX)"
socket_name=orchestra-qa-wayland
socket="$runtime/$socket_name"
desktop="$QA_PACKAGE/linux-unpacked/ai.hugr.orchestra.beta"

# The QA driver owns the outer X authority. The ordinary Desktop account
# receives only the Wayland socket after the compositor is ready.
openbox --sm-disable >"$QA_EVIDENCE/openbox.log" 2>&1 &
window_manager_pid=$!
trap 'kill "$window_manager_pid" 2>/dev/null || true' EXIT
sleep 0.8

XDG_RUNTIME_DIR="$runtime" weston --backend=x11 --renderer=pixman --no-config --idle-time=0 --width=1560 --height=1030 --socket="$socket_name" >"$QA_EVIDENCE/weston.log" 2>&1 &
display_pid=$!
trap 'kill "$display_pid" "$window_manager_pid" 2>/dev/null || true' EXIT
for attempt in {1..100}; do
  if [ -S "$socket" ]; then break; fi
  if ! kill -0 "$display_pid" 2>/dev/null; then
    cat "$QA_EVIDENCE/weston.log"
    exit 1
  fi
  sleep 0.15
done
if [ ! -S "$socket" ]; then
  cat "$QA_EVIDENCE/weston.log"
  echo 'The Wayland compositor did not publish its socket.'
  exit 1
fi
chgrp "$QA_RUNNER_GID" "$runtime"
chmod 0710 "$runtime"
chown "$QA_RUNNER_UID:$QA_RUNNER_GID" "$socket"
chmod 0600 "$socket"
weston_window="$(timeout 15s xdotool search --onlyvisible --sync --class "^Weston Compositor$" | head -1)" || true
if [ -n "$weston_window" ]; then
  xdotool windowmove "$weston_window" 10 12
  timeout 10s xdotool windowactivate --sync "$weston_window" || xdotool windowfocus "$weston_window"
fi

env CI=true python3 "$workspace/.github/provisioned-qa/custody-launcher.py" "$QA_TOKEN" "$QA_RUNNER_UID" "$QA_RUNNER_GID" "$socket" "$desktop" >"$QA_EVIDENCE/desktop-launch.log" 2>&1 &
app_pid=$!
finish() {
  # Log only fixed runtime markers to diagnose this disposable runner setup.
  # The journey verdict is recorded independently using the physical window.
  {
    if test -d "/proc/$app_pid"; then
      ps -o uid=,comm= -p "$app_pid"
    fi
    systemctl show "orch-qa-custody-$QA_TOKEN" -p ActiveState -p SubState -p MainPID
    stat -c 'custody socket uid=%u mode=%a type=%F' "/run/orch-qa-$QA_TOKEN/custody.sock"
    cat /proc/sys/kernel/yama/ptrace_scope
    find /tmp -maxdepth 8 -path '/tmp/orchqa-*/.config/*/logs/*/main.log' -print0 |
      xargs -0 -r grep -o -E 'activity custody unavailable|sidecar connection started|sidecar connected|app starting' || true
  } >"$QA_EVIDENCE/runner-environment.txt" 2>&1
  kill "$app_pid" "$display_pid" "$window_manager_pid" 2>/dev/null || true
}
trap finish EXIT
python3 -u "$workspace/.github/provisioned-qa/drive.py" "$case_name"
