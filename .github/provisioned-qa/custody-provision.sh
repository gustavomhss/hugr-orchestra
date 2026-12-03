#!/usr/bin/env bash
set -euo pipefail

token=${1:?runner token required}
artifact=${2:?artifact bin directory required}
output=${3:?output env file required}

if [[ ${CI:-} != true || $(id -u) != 0 || ! "$token" =~ ^[A-Za-z0-9]{1,18}$ ]]; then
  echo 'Custody provisioning requires a disposable hosted Linux runner, root and a short alphanumeric token.' >&2
  exit 1
fi
if [[ "$artifact" != /* || "$output" != /* || -e "$output" ]]; then
  echo 'Use absolute artifact and fresh output paths.' >&2
  exit 1
fi

root="/var/lib/orch-qa-$token"
runtime="/run/orch-qa-$token"
unit="orch-qa-custody-$token"
broker="$root/bin/orchestra-activity-custody"
credential="$root/desktop.credential"
socket="$runtime/custody.sock"
if [[ -e "$root" || -e "$runtime" ]]; then
  echo 'The fixture token already has provisioned state.' >&2
  exit 1
fi
if [[ ! -f "$artifact/orchestra-activity-custody" || ! -f "$artifact/hugr_omni.node" || ! -f "$artifact/hugr-omni-supervisor" ]]; then
  echo 'The artifact must contain the exact candidate custody CLI, addon and supervisor.' >&2
  exit 1
fi

umask 077
mkdir -m 0700 "$root"
case $(stat -f -c %t "$root") in
  ef53|58465342|9123683e) ;;
  *)
    echo 'The runner custody root is not on ext, XFS or Btrfs.' >&2
    exit 1
    ;;
esac

install -d -m 0700 "$root/bin" "$root/repositories" "$root/worktrees" "$root/quarantine"
install -m 0700 "$artifact/orchestra-activity-custody" "$broker"
install -m 0600 "$artifact/hugr_omni.node" "$root/bin/libhugr_omni_node.so"
install -m 0700 "$artifact/hugr-omni-supervisor" "$root/bin/hugr-omni-supervisor"

export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
export GIT_TERMINAL_PROMPT=0
repository="$root/repositories/fixture"
git -c init.templateDir= init -q "$repository"
printf '/.turbo/\n/node_modules/\n' > "$repository/.gitignore"
printf 'Tracked custody QA fixture.\n' > "$repository/README.md"
git -C "$repository" add .gitignore README.md
git -C "$repository" -c user.name='Custody QA' -c user.email=qa@example.invalid commit -qm 'Create disposable custody checkout'

roundtrip="$root/worktrees/roundtrip"
batch="$root/worktrees/batch"
git -C "$repository" worktree add -q --detach "$roundtrip"
git -C "$repository" worktree add -q --detach "$batch"
chmod 0700 "$roundtrip" "$batch" "$repository"
install -d -m 0700 "$roundtrip/.turbo" "$batch/.turbo" "$batch/node_modules"
printf 'Disposable roundtrip data.\n' > "$roundtrip/.turbo/qa.txt"
printf 'Disposable batch turbo data.\n' > "$batch/.turbo/qa.txt"
printf 'Disposable batch modules data.\n' > "$batch/node_modules/qa.txt"
cat > "$root/registrations.json" <<'JSON'
[
  { "projectID": "qa-custody", "repository": "fixture", "worktree": "roundtrip" },
  { "projectID": "qa-custody", "repository": "fixture", "worktree": "batch" }
]
JSON

/usr/bin/python3 - "$credential" <<'PY'
import os
import secrets
import sys

fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
with os.fdopen(fd, "wb") as stream:
    stream.write(b"ORCHESTRA-ACTIVITY-APPROVAL-V1\n" + secrets.token_bytes(32))
PY

systemd-run --unit="$unit" --collect --quiet --uid=root   --property=Type=exec --property=RuntimeMaxSec=25min   --property="RuntimeDirectory=orch-qa-$token" --property=RuntimeDirectoryMode=0755   --property="StandardInput=file:$credential"   --working-directory="$root" --setenv="HOME=$root" --setenv=PATH=/usr/bin:/bin   --setenv="HUGR_OMNI_ADDON=$root/bin/libhugr_omni_node.so"   --setenv="HUGR_OMNI_SUPERVISOR=$root/bin/hugr-omni-supervisor"   "$broker" --root "$root" --socket "$socket"

# Readiness uses only the operating system's listening-socket metadata.
for attempt in {1..120}; do
  if [[ -S "$socket" ]] && systemctl is-active --quiet "$unit"; then
    (
      set -o noclobber
      {
        printf 'export QA_CUSTODY_RESTORE=%q\n' "$roundtrip/.turbo"
        printf 'export QA_CUSTODY_EMPTY_ONE=%q\n' "$batch/.turbo"
        printf 'export QA_CUSTODY_EMPTY_TWO=%q\n' "$batch/node_modules"
        printf 'export QA_CUSTODY_DESTINATION=%q\n' "$root/quarantine"
      } > "$output"
    )
    chmod 0644 "$output"
    exit 0
  fi
  if systemctl is-failed --quiet "$unit"; then
    break
  fi
  sleep 0.5
done
journalctl --unit="$unit" --no-pager --lines=30 >&2
echo 'The real Linux custody service never opened its socket.' >&2
exit 1
