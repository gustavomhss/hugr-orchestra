# Custody r11: source-only transport recovery

This package has not launched a watcher, used SSH, captured a checkpoint, admitted
native input, touched a credential value or changed a host. Root owns the actual
new host, its source/map/route review, cold preflight and single watcher launch.

## Observed failure and bounded change

Host46811122274 stopped at2026-12-02T09:22:46Z after its real durable checkpoint ACK
aged past900seconds. Its watcher last accepted c836ddab7f0b4c1aa24c0511dadd6ab4 at
09:07:45.979Z. The next checkpoint1ef1273a5bbe4241ae671528d9caa60e was captured,
then receive produced three SSH exit255 failures. No accepted local checkpoint
or ACK for that ID exists in the observed custody directory. The original helper
discarded SSH stderr, so the transport-level cause remainsUNKNOWN. An outage of
the endpoint, local network, SSH or tunnel is not distinguished by these records.

The qualified watcher remains byte-identical at SHA256
319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd.
The existing sol-ratified-ssh is also unchanged. This wrapper:

- uses180seconds between successful capture cycles, a value already supported by
  the qualified parser, rather than the previous wrapper's450seconds;
- retains the original18000second lifetime,3-consecutive-failure limit,
 660second per-operation timeout, actual transfer/hash/fsync/ACK ordering and
 900second native ACK freshness guard;
- uses a dedicated pinned SSH adapter with the same authentication, strict host
 key check, no connection multiplexing and25second connection timeout;
- adds only ServerAliveInterval=15 and ServerAliveCountMax=3 to SSH liveness;
- records operation start/end, phase, host tuple, route hashes and fixed public
 status, while retaining raw SSH stderr solely in new owner-private files;
- preserves the two newest own durable ciphertexts, all receipts, all ACKs,
 source checkpoints, baseline/final artifacts and transport diagnostics.

Keepalive does not renew custody. A failed or old snapshot never receives a
fabricated ACK. No timeout or liveness option guarantees endpoint availability.
The original660second helper timeout is intentionally unchanged; the lower cadence
and SSH liveness reduce exposure, but a persistent outage can still trigger the
correct900second native stop. A later change to transfer deadlines needs its own
explicit review and source qualification.

## Binding prepared by the root operator

Create a fresh owner-private directory R/tutubom-custody-r11-ACTUAL_RUN_ID,
whereR is /Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130.
The binding JSON must be inside that directory. Do not precreate its
transport-diagnostics subdirectory. Do not reuse a retired host or existing start
record. The root's normal cold preflight must finish after actual baseline upload
and before runtime startup/native input. This wrapper consumes that exact preflight
readback; it does not itself assert a new remote observation.

Required binding fields:

| Field | Required actual value |
| --- | --- |
| schema | sol-custody-binding-r11 |
| sourceManifestSHA256 | SHA256 of this package's source-manifest-r11.json |
| executionHost | Exact runID,jobID,attempt,workflowSource,branch tuple; branch must be sol-v10-transport |
| mappingPath,mappingSHA256 | Actual new-host transport map and exact file hash |
| sourceCheckpoint | The map's complete pairedCheckpoint object, unchanged |
| newHostBaselineArtifact | Actual new baseline artifactID,artifactDigest,qualificationReceipt:false |
| baselineMetadataPath,baselineMetadataSHA256 | Saved actual GitHub baseline metadata and hash |
| prestartReadbackPath,prestartReadbackSHA256 | Saved cold preflight and hash |
| outputDirectory | Fresh R/tutubom-custody-r11-RUN directory |
| checkpointDirectory | outputDirectory/checkpoints-RUN |
| diagnosticDirectory | outputDirectory/transport-diagnostics |
| qualifiedWatcherPath | R/sol-native-checkpoint-watch-d32765ac.py |
| routeDirectory | /private/tmp/sol-native-reopen/host-RUN |
| routeSHA256 | Exact SHA256 map with hostname,username,known_hosts keys |
| cloudflaredPath | /private/tmp/sol-native-reopen/cloudflared |
| cloudflaredSHA256 | Actual reviewed transport binary SHA256 |
| intervalSeconds,maxRuntimeSeconds,maxConsecutiveFailures,nativeAckMaxAgeSeconds | 180,18000,3,900 |

The saved prestart readback must contain the exact executionHost,baseline and
sourceCheckpoint; flags restore-verified=true,baseline-accepted.json=true,
runtime-ready=false; credentialsRedacted=true; pendingInputs=0,enabledSchedules=0,
runningScheduledTasks=0; and sessions equal to mapping.boundary.sessions.
No credential values belong in this binding. The adapter references only the same
existing owner key path as sol-ratified-ssh and inspects metadata, never its bytes.

## Root-owned launch

After Actions-only fixture qualification and review, root starts exactly one
custody_watch_r11.py process with these three wrapper flags and the qualified
watcher's ordinary arguments:

```text
--source-manifest-sha256 ACTUAL_PACKAGE_SHA256
--binding ABSOLUTE_ACTUAL_BINDING_PATH
--binding-sha256 ACTUAL_BINDING_SHA256
--ssh-helper ABSOLUTE_PACKAGE_PATH/custody_ssh_r11.py
--run-id ACTUAL_RUN_ID
--remote-root /home/runner/work/_temp/sol-native-recovery
--checkpoint-operator-relative operator/sol-native-checkpoint.py
--directory ACTUAL_OUTPUT_DIRECTORY/checkpoints-ACTUAL_RUN_ID
--recipient EXISTING_OWNER_PUBLIC_AGE_RECIPIENT
--session-id ses_ddcdd167effe1eV28PIu3oGtEJ
--project-id 6d2de99a197af9c167f4291bc31321b4dd341c0c
--interval-seconds 180
--max-runtime-seconds 18000
--max-consecutive-failures 3
--technical-state running
```

Do not use--once. Preserve stdout/stderr in the new private watcher log. The
adapter must have owner executable permission. The host remains responsible for
requiring a real durable ACK before its runtime startup, and root must read back
the first durable capture and runtime-ready state before native input. Do not
restart this process to reset its lifetime. Orderly custody stop continues to use
only its own checkpoints-RUN/stop-checkpoints sentinel at a durable boundary.

## Diagnostics and Actions-only verification

transport-diagnostics contains one request,started,finished JSON triple and
stderr.private.log per SSH invocation. A missing finished record identifies an
abrupt interruption without inventing an exit code. The finished record contains
only fixed status, times, phase and stderr hash/length; raw stderr is private.
Inspect it only when needed, without printing secrets or generic unfiltered logs.
The adapterexecsSSH, so the qualified subprocess timeout still targets the actual
SSH process. No extra adapter process remains waiting outside that timeout.

The included test_custody_r11.py contains pure guard/command/diagnostic fixtures;
it refuses direct execution outside GitHub Actions Linux. Run there with:

```sh
python3 test_custody_r11.py
```

Tests do not use SSH, network, owner files, live databases or provider credentials.
Fixture success does not qualify a recovered native review or prove a live ACK.
