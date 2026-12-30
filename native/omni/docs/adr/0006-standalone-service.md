# ADR-0006 — A local service discovers processes independently of their launcher

Status: accepted for implementation by the technical lead, 2026-12-02.

## Product decision

Fabric is also a standalone tool that a developer activates once. It discovers the current user's observable
processes without an agent adapter, command prefix, shell hook, injected library, or change to how an agent
chooses tools. This service and the existing process SDK are distributed together and work independently.

Installation is explicit: installing the npm package does not activate a background process. `hugr-fabric install`
registers and starts the service for the current user. The OS service manager starts it on subsequent logins.
No registry publication, local-machine activation, privileged installation, or release tag is part of this change.

The experience is automatic discovery, not universal execution interception. A process that starts and finishes
between samples can be missed. Other users' processes and inaccessible processes are outside this service's
coverage. Those limitations appear in the CLI and user guide, not just in this decision.

## Architecture

- `crates/fabric-service` owns enumeration, native process identity, and capability checks. It builds the
  `hugr-fabric-service` executable. It does not depend on or replace `fabric-supervisor`.
- `bindings/node/cli` owns command parsing, installation, service-manager registration, IPC, and presentation.
  It uses the existing SDK when it needs to run a service-manager command or the foreground service.
- The frozen SDK and host-to-supervisor protocol retain their existing semantics. A process created by the
  SDK still belongs to its private supervisor, including the existing host-death cleanup.
- The daemon uses a separate versioned JSONL protocol over a private Unix socket. The protocol and limits are
  documented in [service-protocol.md](../service-protocol.md).
- The daemon enumerates the current user's processes periodically. Records include a native birth identity,
  name, parent PID, and explicit capabilities. It does not collect command arguments, environment variables,
  process output, or network payloads. It does not persist process history.

## Coverage and authority

Every externally discovered process is `observed`. A matching name, PPID, or apparent relationship to an SDK
supervisor does not make it `managed`. This first service version has no verified supervisor registration or
external adoption mechanism, so it reports zero managed processes. The existing SDK remains the way to create
managed process trees; a later service backend must establish a real ownership boundary before advertising one.

Linux supports an explicit, individual `signal` request where a pidfd can be opened and the current UID and
native birth identity agree. The identity includes the boot ID and process start ticks. A stale identity is
refused. A successful request means a signal was accepted by the kernel, not that the process exited or that a
tree was cleaned up. `signal` is deliberately distinct from the SDK's tree-wide `stop`.

macOS discovery is supported by the implementation, but external signalling is unavailable. Windows service
activation is unavailable in this version. Unsupported operations return a diagnostic, never a successful
fallback. The release evidence lists the OSes actually exercised; a Linux result does not qualify macOS.

The daemon does not infer orphan cleanup from parent disappearance, process names, or a polling gap. Stopping,
upgrading, or uninstalling this service leaves observed processes running. No cgroup migration or Job adoption
is attempted. Installing a user daemon alone does not grant those powers.

## Implementation decisions under PLAN D12

The lead approves the already locked `serde` and `serde_json` workspace dependencies for this separate daemon's
wire format. No new third-party dependency is added. `sysinfo` keeps only its existing `system` feature.
The service's narrowly scoped native system module may use `libc`, with documented safety boundaries, to obtain
UIDs and pinned Linux process identities. This does not extend unsafe use in the process SDK.

The SDK invariants about avoiding host signal handlers, host-side forking, and language parity continue to
govern the SDK. The separate executable has its own lifecycle; adding CLI commands does not add language API
functions or amend the frozen supervisor protocol. Process semantics remain in Rust.

Execution and build qualification for this change uses GitHub Actions on Linux/Azure infrastructure. Automatic
CLI smoke tests use Linux; the full OS matrix remains available for manual qualification. Linux can qualify the Linux implementation and installer behavior; other
platforms remain explicitly unqualified until their native proofs are run. Existing contract tests are unchanged.

## Finite delivery and remaining product work

1. Ship daemon discovery, private IPC, truthful coverage, Linux identity-safe signalling, and bounded requests.
2. Ship install/uninstall, foreground operation, status, process listing, and diagnostics in the npm package.
3. Prove an installed consumer, independently started processes, stale identities, bounded protocol failures,
   and survival of observed processes after service shutdown. Run the existing Linux SDK gate for regression.
4. Record native platform qualification and package/release evidence before calling the standalone release ready.

Complete lifecycle coverage for processes launched outside the SDK remains a separate backend milestone. Its
acceptance requires a genuine OS containment boundary, inheritance at creation, authorization to adopt, and
tests for escaped descendants and daemon failure. It must not be replaced by a heuristic that labels a process
managed. This service is useful independently, but it is not evidence that universal containment is complete.

## Why this boundary

The existing supervisor creates and owns its children. Replacing it with a singleton would change host-death,
stdio, and containment guarantees. Linux cgroup delegation also does not grant arbitrary migration from other
service scopes; a user service cannot assume that observing a PID grants authority over its lifecycle.

References: [ADR-0005](0005-supervisor.md),
[Linux cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html),
[systemd delegation](https://systemd.io/CGROUP_DELEGATION/),
[pidfd_open](https://man7.org/linux/man-pages/man2/pidfd_open.2.html).
