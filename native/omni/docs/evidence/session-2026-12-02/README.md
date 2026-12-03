# Linux managed-session evidence — 2026-12-02

The mechanism proof passed. Installed product acceptance remains pending until its separate receipt is added
here. A successful mechanism proof alone does not qualify the Omni launcher, automatic Bash integration,
observer attribution, terminal behavior or an external agent runtime.

## Mechanism

- Source: [`ed4a445a09d840ce19da8e866484db4698029c99`](https://github.com/gustavomhss/hugr-orchestra/commit/ed4a445a09d840ce19da8e866484db4698029c99).
- Workflow: [47025230075](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47025230075).
- Job: [143976362469](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47025230075/job/143976362469).
- Exact JSON from `OMNI_SESSION_MECHANISM_RECEIPT=` in the job log: [mechanism.json](mechanism.json).
- Ubuntu 24.04, x86_64, systemd 255, cgroup v2, Python 3.12.3, ordinary UID 1001. The receipt records the
  observed kernel version and proof-file hashes. The user manager was already active; no account, linger or
  manager provisioning was needed.

The proof queries effective properties and checks kernel membership while the root and descendants are alive.
It pins native identities with pidfds and checks cleanup before the harness performs its own cleanup. The
double-fork descendant has an independent POSIX session and all descendants resist TERM/HUP with stdio detached.
An independent sentinel survives every case and each harness cleanup.

| Case | Root termination | Unit result / launcher | Ownership oracle |
| --- | --- | --- | --- |
| Normal exit | `CLD_EXITED`, status 0 | `timeout`, launcher 1 | Every descendant identity terminated; cgroup empty or removed. |
| Root SIGKILL | `CLD_KILLED`, status 9 | `signal`, launcher 255 | Every descendant identity terminated; cgroup empty or removed. |
| Broken `KillMode=process` | `CLD_EXITED`, status 0 | `success`, launcher 0 | Descendants remained alive and cgroup populated, as required for the negative control. The harness then cleaned only its own fixtures. |

The first candidate failed because its assertion incorrectly equated a zero root exit with a successful unit
result. [Run 47024665206](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47024665206) demonstrated the
distinction. The repair reads the final `Result`, `ExecMainCode` and `ExecMainStatus` summary retained by
`systemd-run --wait`; its AddRef keeps the unit available before collection. The cleanup, pidfd and cgroup
assertions were preserved. The root status, cleanup result and external preservation are separate checks.

## Installed product

Pending. This section will record the exact candidate, native and CLI regression gates, package hashes,
automatic Bash startup, terminal controls, environment/cwd/umask, observer recovery, bridge-disconnect semantics,
verified stop, startup-file preservation and the unmodified public-agent runtime.

The public-agent test uses a pinned mini-swe-agent runtime with its upstream deterministic model. It must
demonstrate normal tool execution and inherited membership; it is not a live paid-model or model-reasoning claim.

## Qualification boundary

This campaign executes only Linux GitHub Actions. Other Linux combinations, native macOS/Windows service
behavior and the full standalone release matrix are not qualified by this evidence. No registry publication,
release tag or activation on the stakeholder's machine is implied.

The managed boundary is a session whose root exits, not every process on a machine or every child agent's
individual lifetime. Observer death and terminal bridge disconnection are independent events. See
[ADR-0007](../../adr/0007-managed-session.md) for the contract.
