# Immediate custody launcher r12 — source only

This package is invoked by root immediately after the existing owner transport
has produced its actual raw bootstrap readback, map and final restoration
receipt. It does not create a new readiness protocol or start the runtime.
Root is the only live operator. No native input or credential operation is part
of this launcher.

## Observed failure and precise correction

The previous workflow retained a real restored baseline, then waited for the
owner's first durable checkpoint ACK in a loop of 180 iterations of 5 seconds.
Root reported that host 46860061545 reached that deadline at 11:01:47 UTC and
received its first durable ACK at 11:02:00 UTC, 13 seconds too late; runtime
startup was skipped. This is an operational failure and creates no native
approval or qualification result.

The retained original launcher attempt is timestamped 10:49:20.106658 UTC. Its
source imported `custody-source` and pinned the r11 manifest, whose route grammar
required three known_hosts fields. The actual generated host key line had the
normal fourth `runner@host` comment. The reviewed custody r12 package permits
that one narrow comment while still pinning the complete original route bytes.

This launcher uses exactly custody r12 manifest
`c6c0323988e106c5df969e5f7a702a06610dee016220258a24c932e23baabbb2`
and common module
`0cf94e3c15a37e915a2e289d0064edb50b0f3eea08833d34b1835a843d32e752`.
It resolves source, local proof, route, binary, recipient, executable metadata
and disk-space requirements before entering the baseline polling loop. After
the genuine cold preflight and GitHub baseline metadata match, it writes the
same custody binding and launches the existing watcher exactly once.

## Unchanged boundaries

The remote preflight is byte exact to the reviewed r11 file: 5,464 bytes, SHA256
`f35791efb6a3153cf289e4bcf00e3297d76c6388609348d417133a03bd4d7edf`.
It observes the actual host/job markers, installed helper/binding/raw bootstrap,
restored native prefixes, zero pending input, nine redacted credentials and
baseline identity. It makes no Git diff, native API request or runtime start.

The r12 custody wrapper retains the qualified watcher SHA256
`319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd`.
Cadence stays 180 seconds, watcher lifetime 18,000 seconds, maximum consecutive
failures three, SSH keepalive 15/3, and durable ACK freshness 900 seconds. The
launcher's existing baseline wait stays 600 seconds with an 8-second polling
interval. No workflow deadline is changed. The watcher immediately attempts
its first real capture; the normal cadence governs subsequent iterations.

The first ACK is produced only by the qualified receive/verification/fsync/ACK
flow. A launcher PID or success exit does not prove that an ACK exists. The
launch receipt explicitly records `firstDurableAcknowledgmentObserved: false`.
The workflow remains responsible for checking the actual durable ACK before
starting its runtime. No ACK is fabricated, backdated or copied from another
host.

## Prepare everything before the next host

Keep these two directories as siblings:

```
transport-recovery-r11/
  custody-source-r12/
  custody-launch-source-r12/
```

The common module is loaded by exact physical path and exact hash; an old Python
module cache cannot substitute the old r11 source. The launcher verifies the
entire custody r12 source manifest before using it. Its own source manifest must
be a private owned regular file, as in the original launcher. Root prepares the
Mac source directory and mode of `source-manifest.json` before host dispatch.
All launcher sources must remain owned regular files without group/world write.

Before dispatch, root prepares a sequential local driver with the actual-source
pins and future output paths. After the new run/job/attempt and workflow source
are observed, the driver performs the authorized attachment, stage, install,
checkpoint and complete phases, waits read-only for the genuine raw bootstrap,
and invokes the unchanged owner readback. It then hashes that actual map and
raw bootstrap and invokes this launcher immediately, without an intervening
chat or source-preparation step.

The raw bootstrap path is the owner output
`bootstrap-controller-readback-r11.json`. Do not supply
`current-state-restoration-readback-r11.json`: that later receipt adds a map link
and is intentionally refused as a raw-bootstrap substitute. The explicit binding
and helper hashes must identify the exact new host's source; this launcher has
no old run, job, workflow-source, binding or helper default.

```sh
python3 /ACTUAL/NEW/custody-launch-source-r12/launch-custody-r12.py \
  --run ACTUAL_RUN --job ACTUAL_JOB --attempt ACTUAL_ATTEMPT \
  --workflow-source ACTUAL_WORKFLOW_SOURCE --branch sol-v10-transport \
  --source-manifest-sha256 REVIEWED_LAUNCH_MANIFEST_SHA256 \
  --mapping /ACTUAL/OWNER_READBACK/transport-map-r11.json \
  --mapping-sha256 ACTUAL_MAP_SHA256 \
  --binding /ACTUAL/rehost-binding-r11.json --binding-sha256 ACTUAL_BINDING_SHA256 \
  --bootstrap-readback /ACTUAL/OWNER_READBACK/bootstrap-controller-readback-r11.json \
  --bootstrap-readback-sha256 ACTUAL_RAW_BOOTSTRAP_SHA256 \
  --helper-sha256 ACTUAL_REVIEWED_HELPER_SHA256
```

All local files supplied by this CLI are read and hash checked. The map must
match the explicit binding, the raw bootstrap must preserve its cold native
boundary, and the map's bootstrap/helper/binding pins must match the arguments.
The unchanged remote preflight then compares those hashes with actual remote
files before baseline metadata can authorize watcher launch.

The run-specific route remains
`/private/tmp/sol-native-reopen/host-ACTUAL_RUN`. The owner output remains
`recovery-20261130/tutubom-custody-r11-ACTUAL_RUN`. Existing output causes refusal;
no old attempt is deleted or overwritten. Readback filename and schema remain
`watcher-launch-readback-r11.json` / `sol-root-custody-launch-readback-r11`, with
`sourceRevision: r12`. Its `bindingSHA256` still means the custody binding;
`restorationBindingSHA256` names the separate cold-restore binding.

## Source qualification only

Ten synthetic tests cover explicit proofs and pins, current tuple, binding
facts, raw versus map-linked bootstrap, cold-state refusal, placeholder and
preservation requirements, exact preflight/route source, watcher arguments and
unchanged limits. A temporary filesystem fixture also verifies that the production
loader selects the exact r12 sibling, checks its source before import, and refuses
changed bytes, symlinks and a missing r12 even when old r11 source is present.
They use a byte-exact source copy of the custody common module;
they do not call SSH, GitHub, native APIs, the watcher or credential files.

Run only in the separate real Linux Actions source guard:

```sh
python3 /ACTUAL/SOURCE/test_launch_custody_r12.py -v
```

Preparing this package has not run these tests, launched a watcher, opened a
credential or changed the workflow. A passing source guard is required before
root uses the launcher. It does not constitute native C7 acceptance.
