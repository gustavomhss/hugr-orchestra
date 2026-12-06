#!/bin/sh
set -eu
umask 077

candidate=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
test "$(uname -s)" = Linux && test "$(uname -m)" = x86_64 || {
  echo "This evaluation package requires Linux x64." >&2
  exit 1
}
cd "$candidate"
sha256sum --check --quiet SHA256SUMS
test ! -e app/resources/app-update.yml || { echo "Unexpected update feed." >&2; exit 1; }

profile=${ATLAS_DELIVERY_PROFILE:-"${candidate}-profile"}
case "$profile" in /*) ;; *) echo "ATLAS_DELIVERY_PROFILE must be an absolute path." >&2; exit 1 ;; esac
profile=$(realpath -m -- "$profile")
case "$profile" in "$candidate"|"$candidate"/*|/) echo "The profile must be separate from the candidate." >&2; exit 1 ;; esac
mkdir -p -- "$profile"
identity=$(sha256sum CANDIDATE.json | cut -d ' ' -f 1)
marker="$profile/.atlas-delivery-candidate"
if [ -f "$marker" ]; then
  test "$(cat "$marker")" = "$identity" || { echo "This profile belongs to another candidate." >&2; exit 1; }
elif [ -n "$(ls -A -- "$profile")" ]; then
  echo "Use an empty directory or this candidate's existing evaluation profile." >&2
  exit 1
else
  printf '%s\n' "$identity" > "$marker"
fi
chmod 700 -- "$profile"
for directory in data config cache state runtime temporary home; do
  mkdir -p -- "$profile/$directory"
  chmod 700 -- "$profile/$directory"
done
mkdir -p -- "$profile/data/orchestra" "$profile/config/orchestra"
printf 'Atlas evaluation — Linux x64 beta\nPersistent profile: %s\n' "$profile"

# The environment is an allowlist. No provider token, owner credential, startup injector or installed server setting
# crosses this boundary. HOME and CODEX_HOME are neither assigned nor repurposed. Core uses its explicit test-home.
exec env -i \
  PATH=/usr/bin:/bin \
  LANG=C.UTF-8 LC_ALL=C.UTF-8 \
  DISPLAY="${DISPLAY:-}" XAUTHORITY="${XAUTHORITY:-}" DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-}" \
  XDG_DATA_HOME="$profile/data" XDG_CONFIG_HOME="$profile/config" XDG_CACHE_HOME="$profile/cache" \
  XDG_STATE_HOME="$profile/state" XDG_RUNTIME_DIR="$profile/runtime" \
  TMPDIR="$profile/temporary" TMP="$profile/temporary" TEMP="$profile/temporary" \
  SHELL="$candidate/launch.shell" ENV=/dev/null BASH_ENV=/dev/null \
  ORCHESTRA_TEST_HOME="$profile/home" ORCHESTRA_CONFIG_DIR="$profile/config/orchestra" \
  ORCHESTRA_DB="$profile/data/orchestra/atlas-delivery.sqlite" ORCHESTRA_INHERIT_CREDENTIALS=0 \
  ORCHESTRA_DISABLE_AUTOUPDATE=true \
  "$candidate/app/ai.hugr.orchestra.beta" "$@"
