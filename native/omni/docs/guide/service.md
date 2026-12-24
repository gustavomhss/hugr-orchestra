# Use HuGR - Fabric as a local service

Before switching from Omni, [disable its Bash integration](../migration.md). The two releases own different service units and session directories.

Fabric has a background process observer and an optional integration for managed Linux work sessions. After
one-time setup, open a terminal and run your programs and agents normally. Commands inside a supported session
inherit its ownership at creation; the agent needs no Fabric-specific prompt, adapter or command prefix.

The [published npm package](https://www.npmjs.com/package/hugr-omni/v/0.1.0) includes the preview service.
The process SDK has its own output capture, timeouts and process-tree contract.

## Activate once

Install the package in a stable location. On Linux, use `./node_modules/.bin/omni` for a local npm
installation or put that directory on your PATH. To enable automatic Linux Bash sessions, run both
commands below. The first registers the observer for your user. The second edits your Bash startup files.

```sh
hugr-fabric install
hugr-fabric sessions enable --shell bash
```

Open a **new interactive Bash terminal**. Keep using ordinary commands, including your usual agent command.
The currently open shell and processes that were already running are not moved into a session.

Inspect the result:

```sh
hugr-fabric sessions status
hugr-fabric sessions list
hugr-fabric status
hugr-fabric ps
```

`install` registers the observer for your current user, starts it, and waits for a healthy response. It uses
systemd user services on Linux and a LaunchAgent on macOS. The observer starts again at login and samples the
current user's processes about once a second. It collects names and process metadata, not arguments, environment
values or output. It also discovers processes launched outside managed sessions.

`sessions enable --shell bash` enables the Linux session integration. It preflights the backend, records the
absolute real Bash and native launcher paths, and prepends an owned block to `.bashrc` and the effective login
profile. The login profile is the first existing `.bash_profile`, `.bash_login` or `.profile`; `.bash_profile`
is created only when none exists. Repeating enable is idempotent. Existing content, POSIX modes and file groups
are preserved. Foreign or insecure configuration, files with special permission bits, and changed owned blocks
are refused.

Neither command requires sudo, changes your login shell, changes global `SHELL`, enables linger or configures an
agent. The npm package has no lifecycle installation script. Logout still follows your system's user-service
policy. The integration requires Linux, cgroup v2, systemd 254 or later, an already working user systemd manager,
and Bash. In a container or login without that manager, the diagnostic is explicit; no alternate manager is
installed automatically.

## What a managed session owns

One transient systemd user service owns one session root and its descendants. The root is the program recorded
as the unit's `MainPID`; for automatic terminal entry, it is Bash. Forked children inherit the cgroup. Ordinary
`setsid`, double-fork and reparenting do not move them out of the session.

When that root exits normally or is killed, systemd stops the remaining session members. It sends TERM and
escalates to KILL after a two-second grace period. The observer's sampling interval does not control this cleanup.
Session attribution combines a private receipt, the live unit activation and actual kernel cgroup membership.
Executable names, parent PIDs and environment markers do not establish ownership.

| Event | Behavior |
| --- | --- |
| Root Bash exits or crashes | Remaining members of that session are stopped. |
| An agent child exits while the root Bash remains alive | The session remains alive. This version does not create an independent lifetime for every command. |
| Observer crashes, stops or restarts | Running sessions remain owned by systemd. A restarted observer verifies their receipts again. |
| Terminal bridge disconnects | Distinct from root exit. A root that survives or ignores HUP can keep running. Disconnection alone is not a cleanup guarantee. |
| `hugr-fabric sessions stop <id>` | Revalidates the unit activation and confirms that the owned cgroup has become empty or disappeared. |
| An external process is running | It is preserved during session cleanup and observer shutdown. |

The native launcher's exit status includes the systemd unit's cleanup result. A root can exit with status zero
while a resistant child forces a stop timeout; in that case the launcher can return nonzero even after the child
has been killed. Root exit, unit result and confirmed cleanup are separate facts. This does not change exit
codes of ordinary commands executed inside a still-running shell.

The boundary covers new supported work sessions, not the entire machine. Existing processes, other users
and GUI/IDE/cron work launched outside a managed session are outside it. Only Bash receives automatic onboarding;
another shell started inside a managed session inherits its membership. A terminal embedded in an editor is
covered only if it starts an eligible Bash with normal startup files or already inherits a managed session. This is
lifecycle management for cooperative workloads, not a security sandbox against code deliberately moving itself
to another cgroup it is authorized to use.

Work requested through an independent daemon, such as a container engine or another service manager, may be
created outside this cgroup. Owning the client command does not acquire ownership of that daemon's workloads.

## Bash startup and context

Automatic entry requires an interactive Bash, real terminals on stdin/stdout/stderr, and no command string.
`bash -c ...`, scripts and noninteractive shells are not rewritten into new work sessions. A nested Bash inside
a verified session continues in that same session. A forged environment marker cannot declare a session managed.

The early startup block runs before existing user startup content. After entry, the inner Bash verifies that it
is already inside the session and continues that content once. System-wide startup such as `/etc/profile` may
run again during login-shell re-entry; administrators should keep system-wide login initialization idempotent.
If a new higher-priority login profile appears later, `sessions status` reports the configuration drift.

The launcher preserves the caller's cwd, umask, literal arguments and supported environment values. The root
helper clears the manager's extra environment and restores only the caller's approved keys, so an absent caller
variable stays absent. Systemd activation metadata such as `INVOCATION_ID`, `NOTIFY_SOCKET`, `JOURNAL_STREAM`
and socket-activation variables are excluded. Invalid environment names, exported Bash function variables and
non-UTF-8 transport values are diagnosed before entry rather than silently changed.
`FABRIC_SESSION_ID` is regenerated as an informational hint; membership and the receipt remain authoritative.

If the native binary is missing or the manager is unavailable during the hook's preflight, it emits a diagnostic
and lets the original shell continue. An uncertain candidate Fabric cgroup cannot trigger another entry, preventing
recursive launches without pretending that ownership was verified. There is a narrow failure interval after
preflight: once the shell has successfully exec'd the launcher, a subsequent manager failure can end that startup.
Fabric does not reopen a shell on every nonzero session result, since that can be a legitimate program exit.

## Read the coverage accurately

| Report | Meaning |
| --- | --- |
| Process `mode: observed` | Found in the current user's last successful process sample; lifecycle ownership is not established. |
| Process `mode: managed`, with `sessionId` | Its native identity and cgroup match a currently verified managed session. |
| `counts.observed` / `counts.managed` | Separate totals for observed-only and managed processes. Returned rows can be bounded independently. |
| `coverage.sessions` | Number of verified active managed sessions in the sample. |
| `signal: pidfd` | On Linux, an explicit signal can address that individual native identity after revalidation. |
| `signal: none` | Individual external signalling is unavailable for that record/platform. |
| `treeStop: false` | There is no arbitrary per-process subtree-stop operation. Use the explicit session operation for its whole unit. |
| `stdio: false` | The observer does not capture the process's input or output. Interactive I/O stays with the terminal. |
| Incomplete, stale or failed sample | Coverage is degraded; a failed manager or receipt check does not become a healthy empty inventory. |

Processes hidden by OS permissions are outside the sample. Polling can miss a short-lived process, even though
its lifetime inside a session remains governed by systemd. Parent IDs describe an observed relationship and
never authorize cleanup. A completed session's stale record is not sufficient to classify another process as
managed. A unit with a different activation identity is not the session named by the receipt.

The SDK continues to supply managed process trees for applications that call `run()` or `spawn()`. The observer
does not attach to private SDK supervisor channels or infer SDK ownership from executable names.

## Commands

| Command | Purpose |
| --- | --- |
| `hugr-fabric install` | Register and activate the observer; repeating it is idempotent. |
| `hugr-fabric sessions enable --shell bash` | Enable automatic entry for new eligible Bash sessions. |
| `hugr-fabric sessions status` | Check the integration configuration and current backend/session state. |
| `hugr-fabric sessions list` | List verified managed sessions independently of the observer's lifetime. |
| `hugr-fabric sessions stop <id>` | Stop the verified session and confirm the cleanup postcondition. |
| `hugr-fabric sessions disable` | Remove intact owned startup blocks, preserving unrelated edits and active sessions. |
| `hugr-fabric status` | Check the observer, inventory freshness, counts and limitations. |
| `hugr-fabric ps` | List the current sample, process modes and opaque `pid:birth` identities. |
| `hugr-fabric doctor` | Check package, state location, live IPC and sample health. |
| `hugr-fabric daemon` | Run the observer in the foreground. |
| `hugr-fabric signal <pid:birth>` | Explicitly send TERM to one Linux process identity. |
| `hugr-fabric signal <pid:birth> --force` | Explicitly send KILL to that identity. |
| `hugr-fabric uninstall` | Remove the observer while preserving workloads and the private state directory. |

Commands other than `daemon` accept `--json`. Errors return a nonzero exit status; degraded coverage is not
reported as healthy. `--help` works without loading a native addon. Match the CLI and service versions: the
session-capable service uses IPC v2. After upgrading, run `hugr-fabric install` to restart the matching observer.

Copy the full process identity from `ps` when signalling; a bare PID is refused. The Linux backend pins a pidfd
and rechecks birth and user identity without a numeric-PID fallback. Success means the kernel accepted the
signal, not that exit is confirmed. Signalling a managed root can cause systemd to clean its session as a
consequence of root exit. Use `sessions stop` when you need an explicit, confirmed whole-session operation.
Run that stop command from outside its target session to receive the confirmation: a caller inside the session
is itself among the processes being stopped.

To remove automatic entry, run `hugr-fabric sessions disable`. It removes only exact owned blocks and preserves other
startup edits; an owned block that someone modified is reported rather than guessed at. Existing sessions keep
running. To remove the observer too, then run `hugr-fabric uninstall`. Neither operation silently stops your work.

## State and privacy

The default directory is `$XDG_STATE_HOME/hugr-fabric` on Linux, or `~/.local/state/hugr-fabric` when unset. macOS uses
`~/Library/Application Support/hugr-fabric`. `--state-dir /absolute/path` or `HUGR_FABRIC_STATE_DIR` selects another
location; use the same directory for installation, integration and subsequent commands.

State directories are private (`0700`), and sockets/records are private (`0600`). Existing insecure paths and
unexpected symlinks are refused. Unix sockets have short path limits; choose a shorter private absolute path
if your home/state location is too long. The observer stores no process history. A session receipt contains its
random ID, unit, activation identity, root native identity and cgroup, without argv, environment values or cwd.

The shell-integration manifest records its owned blocks and executable paths. The observer's installation
manifest records its service-manager file. Neither authorizes overwriting a file that another application has
replaced. Keep the package installation stable; if you move or upgrade it, inspect `doctor` and `sessions status`
and refresh the relevant installation. Disable the recorded integration before removing its executable files.

Environment values are transferred to the user manager for launching the session, as with a normal user service;
they are not placed in launch command arguments, observer inventory or session receipts. The observer does not
record terminal contents. Same-UID software is outside the isolation claim, including access permitted by normal
OS rules to that user's processes and service manager.

## Source checkout

Use Orchestra's canonical `native/omni` directory or a matching published mirror revision. The build uses the
repository's pinned Rust toolchain:

```sh
cargo build --locked --release -p fabric-service -p fabric-supervisor -p hugr-fabric-node
node bindings/node/cli/main.cjs install
node bindings/node/cli/main.cjs sessions enable --shell bash
```

Contributors run builds and tests through the repository's Linux Actions workflow, not on the stakeholder's
machine. To use discovery alone without a login service, run `node bindings/node/cli/main.cjs daemon` and inspect
it from another terminal. The native `snapshot --json` command is a one-shot diagnostic, not automatic adoption.

## Platform qualification

| Platform | Available boundary | Qualification |
| --- | --- | --- |
| Linux x64 glibc, user systemd >=254 and cgroup v2 | Observer, pidfd signalling, managed Bash sessions and explicit session stop | Mechanism and all 14 installed scenarios PASS on systemd 255 / Bash 5.2.21; exact source, artifacts and regression gates are in the [session evidence](../evidence/session-2026-12-02/README.md). |
| Linux without a working user manager | Native/foreground observation | No managed-session backend or alternate autostart is installed. |
| Other Linux architectures/libcs | Source contains the platform-gated implementation | This session campaign does not qualify unexecuted native combinations. |
| macOS | Experimental observation and LaunchAgent installation | No managed-session backend; native service qualification remains pending. |
| Windows | Existing SDK | Observer activation and managed sessions unavailable. |

The [earlier observer evidence](../evidence/service-2026-12-02/README.md) records its installed Linux baseline.
The SDK's platform matrix is independent. Shipping a native binary or cross-compiling it on Linux does not
qualify its service behavior on another platform. [ADR-0007](../adr/0007-managed-session.md) defines the session
boundary and failure semantics; [service-protocol.md](../service-protocol.md) defines the separate service IPC.
