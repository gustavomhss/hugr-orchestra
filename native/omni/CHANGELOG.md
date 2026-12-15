# Changelog

The new package is `hugr-fabric`. Existing Omni installations stay separate. See the [migration notes](docs/migration.md) for API and CLI name changes.

## 0.1.0 — candidate

This entry describes the current source candidate. Preparation has not assigned a release tag or publication
date, and the candidate version does not reserve an npm name. Use the identified candidate artifacts and their
receipts until registry publication is verified. See [RELEASING.md](RELEASING.md) for qualification and publication.

### Process SDK

- TypeScript `run()` and `spawn()` APIs for finite commands, streaming output, stdin and interactive terminals,
  with a private native supervisor responsible for child lifecycle and cleanup.
- Typed startup errors, explicit timeouts, cancellation and stop, plus process-tree inspection. The precise
  per-platform and escape limits are recorded in [GUARANTEES.md](GUARANTEES.md).
- CommonJS and TypeScript declarations for Node, Bun and Deno. The distribution declares eight native optional
  packages for Windows/macOS/Linux on x64 and arm64, including Linux glibc and musl variants. Deno on musl is N/A.
- Prebuilt addon, supervisor and service binaries inside the native packages. Package installation has no compile
  or download lifecycle hook and does not activate a background service.

### Standalone observer and Linux work sessions

- The `hugr-fabric` CLI can install a per-user observer and report current process inventory, health and actual coverage.
  Observed external processes retain their existing lifecycle; the observer does not capture their stdio.
- Linux adds identity-checked signalling and systemd user installation. Removing the observer preserves unrelated
  processes and the private state directory.
- One-time `hugr-fabric sessions enable --shell bash` onboarding places new eligible interactive Bash terminals in
  systemd user services. Ordinary commands and unchanged agents inherit the session cgroup without a per-command
  prefix or agent adapter. `hugr-fabric sessions list` and `hugr-fabric sessions stop <id>` expose those managed sessions.
- Root-shell exit or crash cleans the remaining session members. Observer restart preserves running sessions.
  Disabling onboarding preserves current sessions and unrelated shell-file edits.

### Qualification and current limits

The managed-session boundary requires Linux cgroup v2, systemd >=254, an active user manager and supported
interactive Bash startup. Existing processes and launches outside that boundary remain observed. A child agent
exiting does not end its still-running parent shell's session; a terminal bridge disconnect is distinct from root
exit. This release does not introduce a machine-wide exec interceptor or security sandbox.

macOS observer/LaunchAgent support remains experimental; managed sessions require Linux, and Windows service
activation is unavailable. The SDK's platform claims follow their own receipts. The
[Linux session baseline](docs/evidence/session-2026-12-02/README.md) names its qualified source and artifacts;
it does not requalify a later candidate or the other native targets.

The Linux candidate at `eaef4498` passed the release and original K4 gate, four installed SDK targets,
and full x64 glibc workloads in [run 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799). See the
[qualification report](docs/evidence/qualification-2026-12-03/README.md) for exact receipts and scope.
Full release-matrix, registry/publisher and owner-publication requirements remain open. Python and crates.io packages are planned
for v0.2.
