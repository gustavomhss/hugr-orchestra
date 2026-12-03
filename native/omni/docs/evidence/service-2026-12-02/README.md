# Standalone service: Linux candidate evidence

Recorded on 2026-12-02 (America/Sao_Paulo). The native gate and installed-service proof are **PASS**.
This receipt qualifies the bounded Linux service capability, not the complete eight-target release.

## Candidate identity

- Canonical source: Orchestra `654b7da4206fd9fbb5e1ef6bd11defec353ec0f3`.
- Omni subtree: `6d73387a78fb86cc689c9b995702c16a87016a45`.
- Version: `0.1.0`, a candidate artifact; this change does not publish or reserve that registry version.
- Host: GitHub Actions `ubuntu-24.04`, Linux x64; installed consumer: Node `22.23.5`.
- [Workflow run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47012298954).
- [Installed-service job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47012298954/job/143932948854).
- [Native regression job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47012298954/job/143932948315).

The service proof uses the real unprivileged Actions account and user systemd manager. In this run the manager
was already active and linger already enabled. Their original state was preserved. The branch that provisions
an initially absent manager was not exercised by this receipt.

## Retained receipts

| File | Evidence |
| --- | --- |
| [build.json](build.json) | Source/tree identity, ELF architecture, addon GLIBC_2.17 floor, static supervisor/service and binary SHA-256 values. |
| [node.json](node.json) | Clean external npm consumer, selected native package, installed binary hashes, Node identity and K9 quickstart output. |
| [service.json](service.json) | Daemon and real systemd phases, exact source/binary identity and manager/linger restoration. |
| [artifacts.json](artifacts.json) | Downloaded artifact digest, both tarball hashes and their complete shipped-file manifests/modes. |

The three runtime/build receipts are copied from the CI artifact without rewriting their contents. The artifact
manifest was read from the downloaded archive, whose SHA-256 agrees with GitHub's artifact digest. No local
product build, test or service activation was used to obtain these results.

| Candidate tarball | SHA-256 |
| --- | --- |
| `hugr-omni-0.1.0.tgz` | `5cc9f516f2c675d7030a8a366d13b4cca7906bb7f05a8d1c6e8d6c18b1f0be60` |
| `hugr-omni-linux-x64-gnu-0.1.0.tgz` | `77dbaea20b0790f95fcbeba5b699bbb21c9468446170d8737e302efc4e255963` |

The CLI entry point and native executables have mode `0755`. Both tarballs include MIT and Apache license
files. The main package contains no native binaries or test files. Its package installation has no lifecycle
scripts. The workflow artifact is retained for seven days; these checked-in receipts preserve the evidence,
but do not extend availability of the tarball download.

## Executed acceptance

The package job passed six artifact controls, the installed Node K9 smoke, and both service lifecycle tests.
The installed service proof established:

1. A process launched independently of Omni appears as `observed`, with no claimed tree ownership or stdio.
2. An identity with a different native birth value is refused, leaving that process alive.
3. An explicit Linux pidfd signal reaches only the selected identity; a separate sentinel remains alive.
4. Stopping and restarting the observer preserves the sentinel.
5. Real systemd user install, repeated install and uninstall work from the installed package.
6. `/proc/<service-pid>/exe` equals the installed executable path, including literal spaces, `$` and `%`.
7. State/socket modes are `0700`/`0600`; uninstall preserves the sentinel and unrelated state data.
8. The test restores the original user manager/linger state and removes its own service registration.

The native job passed the canonical `node scripts/ci.mjs` gate (`ci: green`), including guards, formatting,
Clippy/build, 14 service Rust tests and 31 CLI/client/installer tests. The SDK contract recorded 38 passing
scenarios on Node and 38 on Bun, with no pending or failed scenarios in those Linux contract runs. Existing
explicitly ignored native tests that require separate provisioning remain ignored; they were not counted as
new guarantees. Service `cargo check` for Windows MSVC and macOS arm64 also passed on the Linux runner.

## Boundaries retained

All externally discovered processes remain `observed`; the service reports `managed: 0`. Polling may miss
short-lived processes. Coverage is the current user's observable processes. This is not universal interception,
external tree containment, automatic orphan cleanup, output capture or proof of a security sandbox.

The Node K9 smoke executes the existing quickstart. It does not prove packed-SDK timeout expiry, typed spawn
failure, PTY behavior, post-stop absence of an entire tree, or the separate new SDK guide examples. The native
SDK contract gate is separate regression evidence, not a replacement for those installed-artifact cases.

The product startup KPI K4 remains open: the fast gate's client/echo-supervisor roundtrip test is not the
spawn-to-PID comparison against the standard library. Full WP-H/release evidence also remains to be reconciled.
Linux cross-target `cargo check` does not provide macOS or Windows runtime qualification. macOS service support
remains experimental; Windows service activation is unavailable. Other architectures, musl-host installation,
Bun/Deno installed-service proofs, the full package matrix and registry publication remain outside this receipt.

See [the service guide](../../guide/service.md), [ADR-0006](../../adr/0006-standalone-service.md) and
[the protocol](../../service-protocol.md) for the implemented contract.
