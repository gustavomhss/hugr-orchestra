# ADR-0007 — A managed Linux work session owns its descendants from creation

Status: accepted by the technical lead, 2026-12-02. The mechanism proof passed in Linux GitHub Actions at
`ed4a445a09d840ce19da8e866484db4698029c99` ([run 47025230075](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47025230075));
installed product acceptance and the native gate passed at `1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`
([receipts](../evidence/session-2026-12-02/README.md)). This extends ADR-0006; it does not relabel its external observed processes.

## Goal and first supported boundary

A user enables a generic shell integration once. New supported interactive Bash sessions run under a
systemd user service. Programs and agents inside them keep their normal commands; no per-command Fabric prefix,
provider adapter or SDK import is required. The first supported boundary is a work session, not the whole machine.

The session root is the unit's MainPID. If the root is Bash, a child agent exiting does not end Bash's session.
When the root exits or crashes, the manager stops all remaining processes in that unit. Existing processes,
other users and work started outside these sessions retain their previous coverage. Only Bash receives
automatic onboarding; another shell or program started inside a managed session inherits its membership.
This is lifecycle ownership for cooperative workloads, not a sandbox against a process deliberately migrating
itself to another authorized cgroup.
Requests to an independent container/service daemon do not make that daemon's separately created workloads
descendants of the managed client. Their ownership is outside this session's cgroup boundary.

## Backend decision

Use a transient user **service**, with Type=exec, ExitType=main, KillMode=control-group, SendSIGKILL=yes,
TimeoutStopSec=2s, Restart=no, RemainAfterExit=no and Delegate=no. Systemd creates the root in its cgroup;
descendants inherit membership when created. Neither setsid nor reparenting establishes a new ownership scope.

A scope unit or ExitType=cgroup does not provide the same root lifetime. Fabric does not move arbitrary observed
PIDs into a group, reconstruct ownership from PPID, or write directly to manager-owned cgroup files.
Systemd remains the sole manager. The product needs a working unprivileged user manager, cgroup v2 and systemd
254 or later for literal argv via --expand-environment=no. No sudo is used by the product.

The native session launcher belongs to the separate fabric-service executable. It may replace itself with
systemd-run using argv directly and inherit the real terminal. The existing SDK and its supervisor protocol
remain unchanged. No new Rust or Node dependency is approved or required.

## Failure semantics

| Event | Contract |
| --- | --- |
| Root exits or is killed | Systemd stops remaining unit members and escalates after the finite grace period. |
| Child agent exits while its root shell stays alive | The session stays alive; independent ownership per internal command is not claimed. |
| Observer stops, crashes or restarts | Running sessions are preserved. Ownership stays with systemd; the observer verifies records again after restart. |
| Terminal/bridge disconnects | Distinct from root exit. A root that survives or ignores HUP may keep running; disconnection alone is not a cleanup guarantee. |
| Managed session is explicitly stopped | The operation addresses the verified unit activation, not an arbitrary process subtree. |
| External process remains alive | It is preserved, including during observer and session shutdown. |

The session launcher's exit status is the systemd unit result, including cleanup. If a root exits with status
zero but a resistant descendant requires the stop timeout and forced kill, systemd-run may return nonzero.
Acceptance records the root's exit code, the unit result and the empty cgroup independently. Do not mask a
timeout with SuccessExitStatus, remove the grace period, or claim that the launcher always preserves the root's
exit code. An explicit stop confirms its postcondition even when the manager command reports an error.

## One-time shell integration

The onboarding is `hugr-fabric sessions enable --shell bash`, with matching disable/status operations.
It records an absolute real Bash path and adds an owned early startup block, rather than changing chsh,
global SHELL or an agent configuration. Bash login and non-login startup selection are handled explicitly.

Only interactive sessions with a real terminal and no command string are eligible for automatic entry.
A nested shell already in a verified managed unit continues in the same unit. An environment marker alone is
never proof; stale or forged markers must not bypass verification or cause recursion.
Being inside a candidate Fabric cgroup with a missing/inconsistent receipt or an unavailable manager is
uncertain, never eligible for another automatic entry. The candidate name prevents recursion but does not
grant managed status. The hook also records a local attempt per shell PID across startup files.

Enable preflights the backend before changing startup files. Repeated enable and disable are reversible.
Symlink, foreign, unsafe or changed owned blocks are refused. Disable preserves unrelated edits and active
sessions. Missing binaries or an unavailable manager during preflight produce a clear diagnostic and let the
original shell continue. The implementation and proof must state any failure race after the final exec.
User startup content must execute once; system-wide login startup behavior must be tested and documented.
After a successful exec there is no previous shell to fall back to. A manager failure in the interval after
preflight may therefore end that terminal startup; do not reopen Bash on every nonzero program exit.

## Environment and attribution

Cwd, umask and argv belong to the particular session. --setenv=NAME can transfer values without putting those
values in the launcher's arguments; no import into the manager's global environment is permitted.
The root helper clears the manager's environment and restores only the caller's approved keys, preserving
absence as well as values. Systemd activation variables are excluded. Invalid environment keys and non-UTF-8
transport values are diagnosed before entry rather than dropped silently.
Environment values are never copied into Fabric's inventory, session records, logs or evidence. Session records
are private and contain only unit/activation identity, native root identity, validated cgroup and lifecycle metadata.

A root helper validates its actual MainPID, InvocationID, ControlGroup and effective properties, writes a
private receipt, and execs the real root without changing its PID. The observer must validate the receipt
against live manager state and kernel membership before reporting managed. Unit names and environment variables
alone are insufficient. Reused units, mismatched activations, degraded checks and stale receipts are explicit.

## Acceptance and stages

1. A small Actions proof demonstrates creation-time membership, normal root exit, SIGKILL, resistant
   descendants including setsid/double-fork, preservation of an external sentinel, and a negative cleanup control.
2. The installed Fabric package provides the same mechanism and private attribution.
3. Normal Bash startup after one-time enable enters the managed session automatically; nested shells,
   forged markers, startup-file preservation, input/job control/resize and failure fallback are exercised.
4. Observer crash/restart and bridge disconnection are tested separately from root exit.
5. An unmodified public agent runtime executes normal shell commands within the session. A deterministic
   model fixture may be used, but the receipt distinguishes that from a live paid model invocation.
6. Native/CLI regression gates, installed acceptance, independent review and merge checks pass on Linux.
   Exact source, artifact hashes and receipts are retained.

The SDK API/protocol stays frozen. The separate service IPC may evolve with an explicit version and matching
CLI/tests/doc updates. All new code files stay below 400 lines. No local product execution, native macOS/Windows
runner, user-machine activation, registry publication or release tag is part of this work.

## Primary references

- [systemd-run 255](https://www.freedesktop.org/software/systemd/man/255/systemd-run.html)
- [service lifetime](https://www.freedesktop.org/software/systemd/man/255/systemd.service.html)
- [kill policy](https://www.freedesktop.org/software/systemd/man/255/systemd.kill.html)
- [scope lifetime](https://www.freedesktop.org/software/systemd/man/255/systemd.scope.html)
- [cgroup v2 inheritance](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [single writer and delegation](https://systemd.io/CGROUP_DELEGATION/)
