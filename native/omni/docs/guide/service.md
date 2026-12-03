# Use Omni as a local service

The standalone service discovers your running processes automatically. Activate it once, then keep using your
terminal, editor, scripts and agents normally. You do not need an agent adapter, a shell hook, or an `omni`
prefix on each command.

This is a pre-release capability. The package has not been published by this change. Use a candidate artifact
whose source and CI results are recorded, or build the matching source checkout. The service is separate from
the existing process SDK: observation does not transfer ownership of processes to Omni.

## Activate once

After installing the candidate package, run:

```sh
omni install
omni status
omni ps
```

`install` registers a service for your current user, starts it, and waits for a healthy response. It uses systemd
user services on Linux and a LaunchAgent on macOS. There is no npm lifecycle script, sudo request, change to
shell startup files, or agent-specific setup. The service starts again at login. Linux installation does not
enable linger; logging out follows the system's normal user-service policy.

Your commands continue to execute normally. The daemon samples processes about once a second, including
processes already running before it started. `ps` displays their identities and available capabilities.
It collects names and process metadata, not command arguments, environment variables, or output.

On Linux, a working user systemd manager and login session are required. In containers or sessions without one,
use the foreground mode or resolve the manager diagnostic; installation does not silently fall back to another
startup mechanism. The daemon can be launched directly on a supported Unix system without systemd.

## Understand the coverage

| Report | Meaning in this version |
| --- | --- |
| `observed` | A process of the current user was found in the last successful sample. |
| `managed: 0` | The global service has no adoption or verified supervisor-registration backend yet. It does not claim lifecycle ownership of discovered processes. |
| `signal: pidfd` | On Linux, an explicit signal can be requested for this native identity; authorization and identity are rechecked when used. |
| `signal: none` | External signalling is unavailable for this record/platform. |
| `treeStop: false` | The service cannot guarantee stopping this external process's descendants. |
| `stdio: false` | The service does not capture that process's input or output. |
| Incomplete, stale or failed sample | Coverage is degraded. `status`/`doctor` report it, and a failed list does not become a successful empty inventory. |

Processes belonging to other users or hidden by OS permissions are outside the scope. Polling can miss a process
that begins and ends between samples. Parent IDs describe a relationship at observation time; they do not
authorize cleanup. The daemon does not kill processes automatically when a parent disappears.

The SDK still supplies managed process trees for applications that call `run()` or `spawn()`. Its private
supervisor, output capture, timeouts, and host-death cleanup continue independently. The service does not
retroactively attach to those private supervisor channels or infer ownership from executable names.

## Commands

| Command | Purpose |
| --- | --- |
| `omni install` | Register and activate the background service; repeating it is idempotent. |
| `omni status` | Check the live daemon, inventory freshness, counts and limitations. |
| `omni ps` | List the current sample, including the opaque `pid:birth` identity. |
| `omni doctor` | Check the service binary, state location, live IPC and sample health. |
| `omni daemon` | Run in the foreground, using the SDK's process lifetime for the daemon itself. |
| `omni signal <pid:birth>` | Explicitly send TERM to one observed Linux identity. |
| `omni signal <pid:birth> --force` | Explicitly send KILL to that individual identity. |
| `omni uninstall` | Remove the registered observer while preserving observed processes and the private state directory. |

All commands except the foreground daemon accept `--json`. Errors return a nonzero exit status. `status`, `ps`
and `doctor` also return nonzero for degraded coverage. `--help` works without loading a native addon.

Copy the full identity from `ps` when signalling. A bare PID is refused. The Linux backend pins a pidfd and checks
the native start identity and user before sending; there is no numeric-PID fallback. Success acknowledges the
kernel accepted the signal. It does not confirm exit, stop a tree, or turn an observed process into a managed one.

## State and privacy

The default directory is `$XDG_STATE_HOME/hugr-omni` on Linux, or `~/.local/state/hugr-omni` when that variable
is unset. macOS uses `~/Library/Application Support/hugr-omni`. `--state-dir /absolute/path` or
`HUGR_OMNI_STATE_DIR` selects another location. Use the same directory for installation and subsequent commands.

The directory is private to your user (`0700`); the IPC socket and files are private (`0600`). Existing insecure
paths are refused. A Unix socket has a short platform-defined path limit; if your home/state path is too long,
choose a shorter private absolute path. The service stores no process history. Its installation manifest records
the owned service-manager file so uninstall can refuse to remove a file another application has replaced.

Installation uses the current package's absolute native executable path. Keep that installation in a stable
location. After upgrading or moving it, rerun `omni install`; if it was removed first, use `doctor` to identify
the missing executable and restore or uninstall the recorded service. Existing foreign service files are not
overwritten. Uninstall keeps the private directory and refuses unexpected ownership or content changes.

## Source checkout

Use the canonical `native/omni` directory in Orchestra, or a matching published mirror revision containing the
service. The build uses the repository's pinned Rust toolchain:

```sh
cargo build --locked --release -p omni-service -p omni-supervisor -p hugr-omni-node
node bindings/node/cli/main.cjs doctor
node bindings/node/cli/main.cjs install
node bindings/node/cli/main.cjs ps
```

The first `doctor` invocation should report that the service is not yet running. After a successful install it
must report a fresh complete sample. To try discovery without installing a login service, use
`node bindings/node/cli/main.cjs daemon` and inspect it from another terminal. A direct native diagnostic is
`target/release/hugr-omni-service snapshot --json`.

## Platform qualification

| Platform | Service implementation | Qualification for this change |
| --- | --- | --- |
| Linux x64 glibc, user systemd | Discovery, private IPC, explicit pidfd signal, install/uninstall | Dedicated Linux CI covers the native daemon and installed package; use the linked run for the exact candidate. |
| Linux without user systemd | Native daemon/foreground discovery; installation reports the missing manager | No alternate autostart is installed. |
| macOS | Discovery and LaunchAgent installation; external signal unavailable | Experimental; native runtime qualification is pending. Linux proofs do not qualify it. |
| Windows | Service activation unavailable; existing SDK remains available | No Windows service qualification is claimed. |

The existing SDK's platform matrix is independent. Shipping a native file or compiling a target does not qualify
its service behavior. [ADR-0006](../adr/0006-standalone-service.md) records the boundary and the next containment
milestone; [service-protocol.md](../service-protocol.md) defines IPC. Universal interception and automatic cleanup
of arbitrary externally launched process trees remain outside the implemented service guarantee.
