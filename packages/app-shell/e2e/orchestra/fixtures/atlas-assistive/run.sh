#!/usr/bin/env bash
set -euo pipefail

export ATLAS_ASSISTIVE_EVIDENCE="$GITHUB_WORKSPACE/test-ci-evidence/atlas-assistive"
export ATLAS_ORCA_DEBUG_FILE="$ATLAS_ASSISTIVE_EVIDENCE/orca-debug.log"
export ATLAS_ASSISTIVE_INPUT_LOG="$ATLAS_ASSISTIVE_EVIDENCE/system-input.jsonl"
export ATLAS_ASSISTIVE_INPUT_URL=http://127.0.0.1:8765
export ATLAS_ASSISTIVE_INPUT_PORT=8765
export PLAYWRIGHT_JSON_OUTPUT_NAME="$ATLAS_ASSISTIVE_EVIDENCE/playwright-runtime.json"
export PLAYWRIGHT_HTML_OUTPUT_DIR="$GITHUB_WORKSPACE/packages/app-shell/e2e/playwright-report"

mkdir -p "$RUNNER_TEMP/atlas-assistive-orca"
cp e2e/orchestra/fixtures/atlas-assistive/orca-settings.json "$RUNNER_TEMP/atlas-assistive-orca/user-settings.conf"
cp e2e/orchestra/fixtures/atlas-assistive/orca-customizations.py "$RUNNER_TEMP/atlas-assistive-orca/orca-customizations.py"

# All processes below belong to this disposable Actions desktop and share its D-Bus session.
openbox --sm-disable > "$ATLAS_ASSISTIVE_EVIDENCE/window-manager.log" 2>&1 &
atlas_window_pid=$!
pulseaudio --start --exit-idle-time=-1 --log-target="file:$ATLAS_ASSISTIVE_EVIDENCE/pulseaudio.log"
pactl load-module module-null-sink sink_name=atlas_test_sink > "$ATLAS_ASSISTIVE_EVIDENCE/audio-sink.txt"
pactl set-default-sink atlas_test_sink
parec --device=atlas_test_sink.monitor --rate=22050 --channels=1 --format=s16le --file-format=wav \
  "$ATLAS_ASSISTIVE_EVIDENCE/orca-audio.wav" &
atlas_audio_pid=$!
speech-dispatcher -d
gsettings set org.gnome.desktop.a11y.applications screen-reader-enabled true
orca --enable=speech --disable=braille --debug --debug-file="$ATLAS_ORCA_DEBUG_FILE" \
  --user-prefs="$RUNNER_TEMP/atlas-assistive-orca" > "$ATLAS_ASSISTIVE_EVIDENCE/orca-process.log" 2>&1 &
atlas_orca_pid=$!
/usr/bin/python3 e2e/orchestra/fixtures/atlas-assistive/input_server.py > "$ATLAS_ASSISTIVE_EVIDENCE/input-server.log" 2>&1 &
atlas_input_pid=$!
trap 'kill "$atlas_input_pid" "$atlas_orca_pid" "$atlas_audio_pid" "$atlas_window_pid" 2>/dev/null || true' EXIT

# Tests wait for actual input-service, Orca speech backend and UI states; no fixed startup sleep.
bun run test:e2e:local --config e2e/playwright.assistive.config.ts --project chromium \
  --workers 1 --retries 0 --repeat-each 1 --trace retain-on-failure --reporter line,json,html
