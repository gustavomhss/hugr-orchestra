# Linux managed-session evidence — 2026-12-02

The mechanism, installed product and native regression gates are **PASS**. The separate receipts below qualify
the automatic Linux Bash session boundary, including an unmodified public agent runtime. They do not qualify
the full standalone release matrix or machine-wide ownership.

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

### Exact candidate

- Canonical source: [`1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`](https://github.com/gustavomhss/hugr-orchestra/commit/1a0139b2e87d38dec9f808deb6aa1ea4f3f38510).
- Omni subtree: `a81e2a96d0bbf69dd0b23b6ad215e97c660364a3`.
- [Workflow 47030843690](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47030843690):
  [installed job 143995022663](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47030843690/job/143995022663),
  [native job 143995022349](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47030843690/job/143995022349).
- Ubuntu 24.04 x86_64, kernel `7.0.0-1020-azure`, systemd `255.4-1ubuntu8.19`, cgroup v2, Bash `5.2.21`,
  Node `22.23.5`, Python `3.12.3`, ordinary UID 1001. The user manager was already active and remained so.
- Version `0.1.0` identifies candidate tarballs; it does not reserve or publish that registry version.

| Retained file | Evidence |
| --- | --- |
| [build.json](build.json) | Exact source/tree, ELF architecture, addon GLIBC_2.17 floor, static service/supervisor and binary hashes. |
| [node.json](node.json) | Clean external npm install, Node identity, installed hashes and K9 quickstart. |
| [service.json](service.json) | Observer and real systemd installation/lifecycle proof; initial manager and linger state restored. |
| [product.json](product.json) | All 14 installed session cases, native identities, effective manager properties, assertions and cleanup. |
| [agent-trajectory.json](agent-trajectory.json) | Actual public-agent trajectory, deterministic model calls, shell action and submission. |
| [artifacts.json](artifacts.json) | Downloaded ZIP digest, tarball hashes, complete shipped-file manifests/modes and receipt hashes. |
| [gates.json](gates.json) | CI references, regression counts, independent review conclusions and qualification limits. |

The five build/runtime/trajectory files are byte-for-byte copies from the
[Actions artifact](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47030843690/artifacts/15683502289).
The downloaded ZIP hash matches GitHub's digest:
`0b632c6880583a543dc25f55c06fd9d70e36a4d5663790e707899584fbe5fa3e`.
Reading and hashing these files did not execute the product locally.

| Candidate tarball | SHA-256 |
| --- | --- |
| `hugr-omni-0.1.0.tgz` | `d1f0de1e4be9e2db8f2ffa621f1cafc6ddbaf1919fe399305036022c92855ddd` |
| `hugr-omni-linux-x64-gnu-0.1.0.tgz` | `8ca5a84bbed4eb3ad982d600838447b3ccdc9a3882bc525da00413daaa196915` |

The main/native tarballs contain 15/6 files. Both include the MIT and Apache licenses; the CLI entry point and
native executables have mode 0755. Neither package has an installation lifecycle script. All three new CLI
modules are shipped. The same built and installed consumer was used for observer and session acceptance;
copying it to a path with literal spaces, `$` and `%` preserved executable/CLI hashes. The artifact expires
after seven days; committed receipts preserve the evidence, not the tarball download's availability.

### Executed scenarios

Every row passed, including its own cleanup and the independent external sentinel checks before and after
harness cleanup. Ownership cleanup is asserted with pinned process identities and cgroup state before the
harness performs any fixture teardown.

| Case | Observed result |
| --- | --- |
| Native normal exit / observer | Observer crash preserved the session; restart reverified it. Mismatched activation degraded attribution and rejected stop. Root exit cleaned resistant children. |
| Native root crash | SIGKILL of the root cleaned its descendants while the observer was dead. |
| Explicit stop | Verified session stop confirmed root termination and empty/absent cgroup. |
| Real PTY bridge death | Killing the systemd-run bridge preserved the HUP-resistant root. The surviving session remained listable and could then be stopped. |
| Shell toggles | Enable/disable were idempotent; startup modes, unrelated edits and refusal paths were exercised. Unavailable manager was proved before the enable refusal. |
| Bash non-login | Automatic entry, ordinary commands, nested session reuse and missing-receipt recursion prevention passed. |
| Bash login | User startup ran once. The trace recorded two system-wide `/etc/profile` passes during re-entry, as documented. |
| Forged markers | Neither a forged session ID nor an exported same-PID attempt marker bypassed verification. |
| Terminal controls | Controlling PTY, Ctrl-Z, fg, resize, Ctrl-C and subsequent shell recovery passed. |
| Command string | Interactive Bash with a command string did not create an automatic session. |
| Disable with a live session | Disable preserved the current session and stopped new automatic entry. |
| Manager unavailable | Original Bash startup continued with a diagnostic after both manager endpoints were made unavailable in the fixture environment. |
| Binary unavailable | Original Bash startup continued with a diagnostic. |
| Public agent | The unmodified mini CLI ran ordinary shell actions; its exit preserved the root session and child; root exit later cleaned them. |

Native launch also preserved literal argv, synthetic environment values and cwd, absence of PATH and activation
metadata, umask 077 and a created file's 0600 mode. Root status and manager cleanup remain separate:
normal root status 0 produced unit `timeout` / launcher 1 with resistant children; root SIGKILL produced unit
`signal` / launcher 255. Both ended the pinned descendants and emptied the cgroup.

The public runtime was [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent), version 2.4.6, pinned to
[`04d809ceab9df28f9adaed044884180159172930`](https://github.com/SWE-agent/mini-swe-agent/tree/04d809ceab9df28f9adaed044884180159172930).
The receipt verifies the Git origin/commit and source hashes for its CLI, model and local environment.
Its upstream DeterministicModel made two calls and its ordinary LocalEnvironment executed the fixture action.
The trajectory records successful submission at zero model cost. This is a real agent-runtime/tool-execution
proof with deterministic model responses, not a paid-model or model-reasoning claim.

### Regression and review

The canonical native fast gate ended `ci: green`: 55 CLI/client/installer tests, 22 service Rust tests,
38 SDK contract scenarios on Node and 38 on Bun, plus workspace tests, formatting, Clippy, static guards and
runtime hardening. The Linux runner also completed service compilation checks for Windows MSVC and macOS
arm64; those are compilation checks, not native execution. Existing ignored tests retain their existing status.
Six artifact controls, the Node K9 quickstart and two installed observer lifecycle tests passed in the package job.
The mechanism proof, repository guards, Atlas guard and CLI smoke were also green for this candidate.
The label-gated multi-platform Omni workflow was skipped; it was not used to run prohibited native jobs.

Independent reviews covered the backend, CLI startup-file safety and final installed receipt. The CLI review
resulted in preserving group/mode and validating all file ancestors. No P0/P1 remained within ADR-0007's boundary.

Earlier candidates exposed a static musl link issue and the manager's omission of empty ExecStop arrays.
The fixes preserve exclusive receipt publication and mandatory scalar policy. The installed harness additionally
needed both manager endpoints invalidated and metadata collection without an agent import banner. These
corrections retained ownership/cleanup assertions; the successful candidate above reran the complete suite.

## Qualification boundary

This campaign executes only Linux GitHub Actions. Other Linux combinations, native macOS/Windows service
behavior and the full standalone release matrix are not qualified by this evidence. No registry publication,
release tag or activation on the stakeholder's machine is implied.

The managed boundary is a session whose root exits, not every process on a machine or every child agent's
individual lifetime. Observer death and terminal bridge disconnection are independent events. See
[ADR-0007](../../adr/0007-managed-session.md) for the contract.
