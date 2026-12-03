# Per-user observation service protocol v1

This protocol belongs to `hugr-omni-service`, not the managed-child supervisor.
The service discovers processes independently of their launcher or agent. External
processes remain `observed`: discovery does not acquire their standard streams,
exit status, parenthood, or tree cleanup guarantees.

## Entry points

```text
hugr-omni-service serve --state-dir /absolute/private/directory
hugr-omni-service snapshot --json
```

`serve` supports Linux and macOS. Other platforms return `UNSUPPORTED` and a
nonzero exit status; they must not report a running service. `snapshot --json`
is a one-shot current-user inventory with the same response shape as `list`.

The caller installs/starts a per-user service once. No command prefix, agent
integration, or manual launch of each observed process is required.

The state directory must be absolute, owned by the service's effective UID and
mode `0700`. The service creates it if absent and refuses symlinks or insecure
existing directories. `service.lock` and `service.sock` have mode `0600`.
It holds an exclusive advisory lock for its lifetime. A stale socket is removed
only after acquiring that lock and checking its type, owner and mode; live
listeners are not replaced. Socket clients must have the service's effective UID.

The socket path is `<stateDir>/service.sock`. After binding and the initial scan,
stdout emits exactly one readiness line:

```json
{"event":"ready","socket":"/absolute/private/directory/service.sock","pid":1234}
```

Readiness means the listener is available. Consult `status` for scan health.
SIGINT/SIGTERM stop the service using normal OS behavior. Neither shutdown nor
socket recovery sends signals to observed processes.

## Transport and requests

UTF-8 JSON, terminated by a newline; one request/response per Unix connection.
Requests are at most 8 KiB including the newline. Responses are at most 4 MiB
including the newline. There are at most 16 concurrent clients. Reading and
writing each have an absolute five-second budget; slow clients cannot extend
the read budget by sending one byte at a time. No command or shell is evaluated.

```json
{"v":1,"op":"status"}
{"v":1,"op":"list"}
{"v":1,"op":"signal","identity":{"pid":4567,"birth":"boot-uuid:123456"},"signal":"term"}
```

Unknown fields, versions and operations are rejected. `signal` defaults to `term`;
`kill` is an explicit forced signal. The CLI must expose it as an explicit user
action, not an automatic cleanup policy. `stop` is deliberately not an operation:
the core's `stop()` means tree cleanup, while this operation addresses one process.

## Response envelope

```json
{"v":1,"ok":true,"result":{}}
{"v":1,"ok":false,"error":{"code":"STALE_IDENTITY","message":"The process identity changed."}}
```

Inventory errors can include `error.status` with the current health information.
A failed refresh keeps the previous successful inventory and its original age.
`status` still reports that failure; `list` and one-shot `snapshot` fail explicitly
instead of returning a successful empty inventory. `snapshot` also exits nonzero.

## Status and list

`status.result` has this shape; `list.result` adds `processes` at the same level:

```json
{
  "service":{"pid":1234,"version":"0.1.0","platform":"linux"},
  "coverage":{
    "mode":"observed","scope":"current-user","automatic":true,"managed":0,
    "limitations":["Polling can miss short-lived processes."]
  },
  "sample":{
    "sampledAtMs":1796250000000,"lastAttemptAtMs":1796250000000,
    "ageMs":25,"complete":true,"stale":false,"error":null,"unavailableCount":0
  },
  "counts":{"observed":3,"managed":0,"returned":3,"omitted":0},
  "processes":[{
    "pid":4567,"parentPid":4500,"name":"example","birth":"boot-uuid:123456",
    "mode":"observed",
    "capabilities":{"observation":true,"signal":"pidfd","treeStop":false,"stdio":false}
  }]
}
```

The inventory refreshes approximately every 1000 ms. `ageMs` uses a monotonic
clock, not a subtraction of wall-clock timestamps. At more than 5000 ms it is
stale. Before a successful scan the timestamps/age are null and health is stale.
`complete` describes the attempted sample, not interception of all system events.
Inaccessible identities are counted, and transiently vanished processes are
omitted because they are no longer live. A sample holds at most 4096 records;
`counts.observed` retains the total, `counts.omitted` reports the excess, and
`sample.complete=false` plus `sample.error` make truncation explicit.

No command lines or environment variables are requested, returned or stored.
Names are bounded display metadata, not authorization. Parent IDs are descriptive;
the service never infers ownership or cleanup authorization from parenthood.

Linux identities combine the kernel boot ID with `/proc/<pid>/stat` start ticks.
Other platforms return observation identities derived from their process start
time; they are not signal capabilities. Clients must treat `birth` as opaque.
A compact CLI identity can be `pid:birth`, split at its **first** colon.

## Individual signal

Linux only: the exact identity must be in a fresh, complete successful sample and advertise
`signal:"pidfd"`. The service opens a pidfd, verifies that it is live, rechecks the
native start time and UID, then sends the signal through that same descriptor.
There is no numeric-PID `kill()` fallback. PID 1, the service itself, other users,
changed identities and missing processes are rejected. macOS/Windows expose
`signal:"none"` and return `UNSUPPORTED` for this operation.

```json
{
  "v":1,"ok":true,
  "result":{
    "outcome":"signal-sent","scope":"individual",
    "identity":{"pid":4567,"birth":"boot-uuid:123456"},"signal":"term"
  }
}
```

This acknowledges successful delivery to the kernel. It does not confirm exit,
kill descendants, or change the record to `managed`. Processes can exit, fork,
exec or change credentials between samples; the request is revalidated at use.

Error codes include `BAD_REQUEST`, `UNSUPPORTED_VERSION`, `UNKNOWN_OPERATION`,
`REQUEST_TOO_LARGE`, `RESPONSE_TOO_LARGE`, `TIMEOUT`, `BUSY`, `UNAUTHORIZED`,
`SCAN_FAILED`, `STALE_SNAPSHOT`, `INCOMPLETE_SNAPSHOT`, `NOT_OBSERVED`, `STALE_IDENTITY`, `GONE`,
`UNSUPPORTED`, `FORBIDDEN`, `IO`, and `INTERNAL`.

## Evidence

The service is a new capability. Runtime claims require the Linux CI and the
configured platform lanes; source review or a cross-compile is not runtime proof.
No install, test or service activation on the contributor's host is implied.
