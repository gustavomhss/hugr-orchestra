# Per-user process service protocol v2

This protocol belongs to `hugr-fabric-service`, independently of the frozen SDK and
managed-child supervisor protocol. Version 2 adds verified Linux session attribution.
Version 1 clients receive `UNSUPPORTED_VERSION`; install matching CLI and service artifacts.
Discovery alone never acquires ownership of external processes, standard streams,
exit status or a process tree.

## Native entry points

```text
hugr-fabric-service serve --state-dir /absolute/private/directory
hugr-fabric-service snapshot --json
hugr-fabric-service snapshot --state-dir /absolute/private/directory --json
hugr-fabric-service session-probe --state-dir /absolute/private/directory --json
hugr-fabric-service session --state-dir /absolute/private/directory -- PROGRAM ARGS...
hugr-fabric-service sessions --state-dir /absolute/private/directory --json
hugr-fabric-service session-stop --state-dir /absolute/private/directory --id ID --json
```

`serve` supports Linux and macOS. Other platforms return `UNSUPPORTED` and a
nonzero exit status. `snapshot` is a one-shot current-user inventory; its optional
state directory enables the same receipt verification used by the running observer.
Without that directory, snapshot reports observation only.

Managed sessions require Linux, cgroup v2, `/usr/bin/systemd-run` and a reachable
unprivileged systemd user manager, both version 254 or later. No sudo, global manager
environment import, per-agent adapter or SDK change is involved. The public CLI's
one-time supported Bash integration uses these native entry points.

## Private state and observation lifecycle

The state directory must be absolute, owned by the effective UID and mode `0700`.
Existing symlinks, unsafe ancestors and incorrect permissions are refused rather
than repaired. `service.lock` and `service.sock` have mode `0600`. The observer holds
an exclusive advisory lock. Stale sockets are removed only after acquiring the lock
and verifying type, owner, mode and absence of a live listener. Socket peers must
have the observer's effective UID.

After binding `<stateDir>/service.sock` and attempting the initial scan, stdout emits:

```json
{"event":"ready","socket":"/absolute/private/directory/service.sock","pid":1234}
```

Readiness means the endpoint is available; `status` describes scan health.
Stopping, crashing or restarting the observer does not stop managed sessions or
external processes. Session lifecycle remains with systemd, and receipts are
verified again after observer restart.

## IPC transport and requests

UTF-8 JSON, one newline-terminated request/response per Unix connection. Requests
are at most 8 KiB and responses at most 4 MiB, including the newline. There are at
most 16 simultaneous clients. Reading and writing each have an absolute five-second
budget. No shell or command supplied through IPC is evaluated.

```json
{"v":2,"op":"status"}
{"v":2,"op":"list"}
{"v":2,"op":"signal","identity":{"pid":4567,"birth":"boot-uuid:123456"},"signal":"term"}
```

Unknown fields, operations and versions are rejected. `signal` defaults to `term`;
`kill` is an explicit forced individual signal. Session stop is a separate native
operation by session ID, not an arbitrary subtree operation on an inventory row.

```json
{"v":2,"ok":true,"result":{}}
{"v":2,"ok":false,"error":{"code":"STALE_IDENTITY","message":"The process identity changed."}}
```

Native JSON session commands use the same version-2 envelope. Inventory errors can
include `error.status`. A failed enumeration retains the previous successful sample
and its age; list/snapshot fail explicitly instead of returning an empty success.

## Status and list

`status.result` has this shape; `list.result` adds `processes`:

```json
{
  "service":{"pid":1234,"version":"0.1.0","platform":"linux"},
  "coverage":{
    "mode":"mixed","scope":"current-user","automatic":true,"managed":2,"sessions":1,
    "limitations":["Polling can miss short-lived processes."]
  },
  "sample":{
    "sampledAtMs":1796250000000,"lastAttemptAtMs":1796250000000,
    "ageMs":25,"complete":true,"stale":false,"error":null,"unavailableCount":0
  },
  "counts":{"observed":3,"managed":2,"returned":5,"omitted":0},
  "processes":[{
    "pid":4567,"parentPid":4500,"name":"bash","birth":"boot-uuid:123456",
    "mode":"managed","sessionId":"0123456789abcdef0123456789abcdef",
    "capabilities":{"observation":true,"signal":"pidfd","treeStop":false,"stdio":false}
  }]
}
```

`counts.observed` and `counts.managed` are disjoint; their sum is the sample's total.
`returned` counts all returned rows, and `omitted` counts rows beyond the 4096-record
limit. `coverage.managed` is the managed process count; `coverage.sessions` counts
verified running sessions. `coverage.mode` is `mixed` when a managed process was
verified, otherwise `observed`. An observed row omits `sessionId`.

`automatic` describes discovery and does not claim machine-wide interception.
External processes, unsupported shells and work launched outside managed sessions
remain observed. Names and parent IDs are display metadata, never ownership proof.
No command lines or environment variables are read into or returned by the inventory.

The observer refreshes approximately every 1000 ms. Age uses a monotonic clock and
becomes stale after 5000 ms. Missing identities, truncation and failed session
verification make `sample.complete=false` and populate `sample.error`. A manager
failure does not create a healthy empty managed list. When session attribution is
unavailable, current process observations remain visible without a managed claim.
Completed receipts are reconciled only after definitive manager state and an empty
or absent cgroup; ordinary completion does not leave permanent degraded health.
Sessions already deactivating are not listed as running or used for re-entry.

Linux identity is the kernel boot ID plus `/proc/<pid>/stat` start ticks. Other
platforms expose observation identities without signal capabilities. Treat `birth`
as opaque; split a compact `pid:birth` only at its first colon.

## Session probe and re-entry

```json
{"v":2,"ok":true,"result":{"supported":true,"inside":false,"sessionId":null,"reason":"verified"}}
```

| Exit | Meaning | Shell integration action |
| --- | --- | --- |
| 0 | Supported environment, outside a Fabric candidate cgroup | May enter one managed session |
| 10 | Current membership belongs to a verified running session | Continue the current shell |
| 20 | Unsupported, unavailable or uncertain | Diagnose and continue the original shell |

Probe never executes a target or opens a terminal. It checks native membership,
the private receipt, the live root identity and effective manager properties.
`FABRIC_SESSION_ID` is informative only. A forged/stale environment marker outside a
session does not bypass entry. A cgroup component beginning `hugr-fabric-session-`
blocks re-entry when its receipt or manager cannot be verified; that prefix alone
never establishes managed ownership. Existing unsafe state is rejected in preflight.
No automatic shell restart is attempted if an error occurs after the final exec.

## Launch context and lifecycle

`session` repeats the guard and replaces itself with `systemd-run`. It uses `--pty`
when stdin, stdout and stderr are terminals, otherwise `--pipe`, and always uses
`--wait --collect --expand-environment=no`. A nested verified session execs its target
directly without creating a second ownership boundary.

The transient `.service` has `Type=exec`, `ExitType=main`, `KillMode=control-group`,
`SendSIGKILL=yes`, `TimeoutStopSec=2s`, `Restart=no`, `RemainAfterExit=no`, `Delegate=no`,
`KillSignal=SIGTERM` and `FinalKillSignal=SIGKILL`. Systemd creates the root inside the
cgroup. Descendants inherit membership at creation, including through `setsid` and
double-fork. Fabric never adopts an arbitrary PID or writes manager-owned cgroup files.

An internal `session-root` verifies it is the effective `MainPID`, verifies the
activation and policy, publishes the private receipt, and execs the requested
program without changing PID. If the root is Bash, a child agent exiting does not
end the still-live shell's session. Root exit or crash triggers group cleanup.
Bridge/terminal disconnection alone does not guarantee cleanup if the root survives.
This is cooperative lifecycle ownership, not containment against deliberate escape
through another authorized manager, cgroup, remote host or container.

The launcher preserves cwd and umask and transfers environment values through
`--setenv=NAME`, keeping values out of its arguments. The helper receives only a
bounded manifest of names and clears its environment before constructing the target
environment from those names. Variables absent in the caller remain absent even if
present in the manager. Activation metadata (`INVOCATION_ID`, `JOURNAL_STREAM`,
`NOTIFY_SOCKET`, `SYSTEMD_EXEC_PID`, `LISTEN_*`, `WATCHDOG_*`) is excluded, and the helper
sets an informational `FABRIC_SESSION_ID` to the real session ID. No global import occurs.

Systemd transport requires UTF-8 argv, cwd, environment names and values. Names must
be POSIX variable names; Bash exported functions are incompatible. Preflight rejects
these cases explicitly. The name manifest is bounded to 1024 names/32 KiB; the caller
environment to 1 MiB and target argv to 128 KiB. Values are never put in receipts,
inventory responses or Fabric diagnostics. Receipt permissions remain private even with
a restrictive caller umask; existing permissions are never repaired.

The exit code of `session` is the result reported by systemd, which includes cleanup.
It is not an unconditional copy of the root's exit code. For example, a root that
exits 0 while resistant descendants require the two-second escalation can produce
`Result=timeout` and launcher exit 1, even after successful containment cleanup.
The mechanism proof records root status, unit result and cgroup completion separately.

## Receipts, listing and stop

`<stateDir>/sessions` has mode `0700`; `<id>.json` has mode `0600`, is bounded to 8 KiB,
and is published atomically without replacing an existing file. IDs are 32 lowercase
hex digits generated from kernel randomness and are never intentionally reused.
Receipt format version 1 is distinct from IPC version 2:

```json
{
  "v":1,"id":"0123456789abcdef0123456789abcdef",
  "unit":"hugr-fabric-session-0123456789abcdef0123456789abcdef.service",
  "invocationId":"abcdef0123456789abcdef0123456789",
  "root":{"pid":4567,"birth":"boot-uuid:123456"},
  "cgroup":"/user.slice/user-1000.slice/user@1000.service/app.slice/hugr-fabric-session-0123456789abcdef0123456789abcdef.service"
}
```

Every admission rechecks effective manager policy, invocation identity, native root
birth/UID and cgroup membership. The receipt contains no argv, cwd or environment.
At most 256 receipts are processed in one batch. Manager subprocesses use absolute
paths, fixed argv, nonblocking bounded output and a two-second query budget; there
is no two-second allowance per receipt. Uncertainty retains the record and fails
verification. Definitively completed records are removed only if the file identity
still matches the one that was read.

`sessions --json` returns a version-2 envelope whose result is an array containing
`id`, `unit`, `invocationId`, `root` and `cgroup` for each verified running session.
Manager unavailability is an error even when that explicit listing would be empty.

`session-stop --id ID --json` accepts only a session ID, revalidates the activation,
and asks systemd to stop that unit. Success requires both disappearance of the
original root identity and an empty/absent cgroup; a nonzero manager response alone
is never treated as successful cleanup. The bounded confirmation can fail explicitly.
The success result is `{"outcome":"stopped","id":"..."}`. Invoke stop from outside
the target session to receive the confirmation; a caller inside it is also stopped.

Systemctl has no atomic compare-and-stop primitive keyed by InvocationID. Unique,
non-reused unit names plus revalidation protect ordinary reuse; this interface does
not claim isolation against malicious processes with the same UID.

## Individual signals

An exact identity from a fresh, complete sample must advertise `signal:"pidfd"`.
Linux opens a pidfd, checks liveness, native birth and all UIDs, then signals that
same descriptor. There is no numeric-PID fallback. PID 1, the observer itself,
changed identities, missing processes and other users are rejected. macOS/Windows
advertise `signal:"none"`. A signal acknowledgment confirms delivery, not exit or
descendant cleanup, and never changes an observed row into managed.

All process rows keep `treeStop:false` and `stdio:false`. Session stop addresses
the complete session, not a selected member's subtree.

Error codes include the v1 transport/inventory codes and `SESSION_STATE`,
`SESSION_MANAGER`, `SESSION_POLICY`, `SESSION_IDENTITY`, `SESSION_UNVERIFIED`,
`SESSION_UNAVAILABLE`, `SESSION_ENVIRONMENT`, `SESSION_CONTEXT` and `SESSION_EXEC`.
Runtime guarantees require the Linux Actions evidence; source review and
cross-compilation alone do not qualify these behaviors on another platform.
