# npm packaging (W14, ADR-0004)

Nine packages, one version. `hugr-fabric` carries `index.js`, `index.d.ts`, and the `hugr-fabric` CLI, with no native file or
lifecycle scripts. Its eight `optionalDependencies` carry `hugr-fabric.node`, `hugr-fabric-supervisor`, and
`hugr-fabric-service` (`.exe` on Windows). Both executables are static musl builds on Linux. The platform packages
declare `os`/`cpu`/`libc`. Installation resolves packaged files without compiling or starting a background service;
`hugr-fabric install` explicitly activates the service. The CLI tests remain in the repository. Nothing here publishes.

The checkout package at `bindings/node/package.json` is private and uses native binaries built from this source;
installing its workspace does not download published platform packages. Its public distribution manifest is
`bindings/node/npm/package.json`. `pack.mjs` checks that all metadata agrees except the checkout's `private` field
and the public manifest's eight optional dependencies, which it independently checks against the build matrix.
Keep both manifests coherent when changing metadata or the version. Payload paths still start at `bindings/node`.
Create public tarballs with `pack.mjs` as below. A raw `npm pack` from `bindings/node` produces a private source
archive, not the public distribution; it still requires the owned Cargo artifacts or explicit native paths.

`0.1.0` is the current **candidate version**. Each row below requires its own native GitHub Actions evidence. Follow
[RELEASING.md](../../../RELEASING.md) for the evidence and owner publication gate, and the
[release qualification report](../../../docs/evidence/release-2026-12-03/README.md) for observed results and remaining gates.

| id | built with | `.node` from | supervisor and service from |
|---|---|---|---|
| `win32-x64-msvc` | Windows | `x86_64-pc-windows-msvc` | same |
| `win32-arm64-msvc` | Windows on Arm | `aarch64-pc-windows-msvc` | same |
| `darwin-arm64` | macOS | `aarch64-apple-darwin` | same |
| `darwin-x64` | macOS | `x86_64-apple-darwin` | same |
| `linux-x64-gnu` | zig, glibc 2.17 | `x86_64-unknown-linux-gnu` | `x86_64-unknown-linux-musl` |
| `linux-arm64-gnu` | zig, glibc 2.17 | `aarch64-unknown-linux-gnu` | `aarch64-unknown-linux-musl` |
| `linux-x64-musl` | Alpine (`rust:1-alpine`), `-crt-static` | `x86_64-unknown-linux-musl` | same, static |
| `linux-arm64-musl` | Alpine (`rust:1-alpine`), `-crt-static` | `aarch64-unknown-linux-musl` | same, static |

The loader (`index.js`) picks the package by `process.platform`, `process.arch` and, on Linux, the C library: the text
of `/usr/bin/ldd`, else `process.report`'s `header.glibcVersionRuntime` (absent on musl). A musl addon links musl's
`libc.musl-<arch>.so.1` dynamically, so a musl Node or Bun can load it; `pack.mjs` checks its `DT_NEEDED`, and that a
glibc addon needs `libc.so.6` and no musl. Deno has no musl build, so musl is proven with npm and Bun only.

## Build one platform as CI does

```sh
node scripts/build-artifacts.mjs linux-x64-gnu    # native host/CPU for this id; --out <dir> (default dist/omni)
```

`scripts/build-artifacts.mjs` is the shared build for the mirror's `release.yml` (then `pack.mjs` and
`verify.mjs`, below) and Orchestra's `omni-artifacts.yml`, which uploads each platform's files as the artifact
`omni-<id>` and, with its `pack` input, also packs and proves like `release.yml` (artifact `npm-<id>`). The candidate
lane at Orchestra `.github/workflows/omni-release-linux.yml` reuses the same build/pack/verify path
for the authorized Linux targets. Per id the builder runs
the build of the table's column with its check: zig with the glibc 2.17 floor read by `objdump -T`; Alpine with the
addon's musl `DT_NEEDED` read by `readelf -d`; native, and on Windows no `vcruntime`/`msvcp` in any shipped import table.
The script stages `hugr_fabric.node`, `hugr-fabric-supervisor[.exe]`, and `hugr-fabric-service[.exe]` under `<out>/<id>/`.
On POSIX, restore the execute bit on both executables after downloading a GitHub artifact. The zig rows need `zig`
and `cargo-zigbuild` on the PATH, and the Alpine rows need Docker on a host of the target's CPU.

Run qualification in the authorized GitHub Actions jobs for the native target. Keep the exact checkout SHA,
target/ABI, runtime identity, binary and tarball hashes, manifests and completed assertions with each receipt.

## Windows signed distribution

The Windows distribution stage uses Microsoft.Windows.Console.ConPTY `1.25.261109001` by default. The builder
checks the pinned NuGet archive hash and signature, the matching PE architecture, the binary hashes, the
Authenticode signatures and pinned Microsoft signer, and the hash of the MIT license. Each Windows native package
carries `conpty.dll`, `OpenConsole.exe`, and `LICENSE-Microsoft-ConPTY.txt` alongside `hugr-fabric-supervisor.exe`.
The archive, package entries and license are pinned in the [ConPTY source manifest](../../../scripts/vendor-conpty.json).

The builder enables the supervisor's `vendor-conpty` Cargo feature and writes `dist/omni/<id>/proof.json` with
source identity and file hashes, plus signature evidence in `checks.vendorConpty`. Both `pack.mjs` and `verify.mjs`
use that stage for the same checkout. Pack into `dist/npm` to keep the stage available throughout verification.
Windows K9 checks the installed payload against the stage and runs the original quickstart.

Run these commands from the Fabric root, `native/omni` in Orchestra. Prepare the canonical main tarball once from the
same checkout on POSIX and make it available as `hugr-fabric-0.1.0.tgz` in `RUNNER_TEMP` on each Windows runner.

```sh
node bindings/node/npm/pack.mjs dist/npm-main --main-only
```

On Windows use the matching native Node, PowerShell (`pwsh`), Rust/MSVC, Bun and Deno. Vendor ingest also needs the
.NET SDK for `dotnet nuget verify`. The three verifier calls exercise separate clean installs.

### Windows x64

```powershell
node scripts/build-artifacts.mjs win32-x64-msvc
node bindings/node/npm/pack.mjs dist/npm win32-x64-msvc
Copy-Item -LiteralPath (Join-Path $env:RUNNER_TEMP 'hugr-fabric-0.1.0.tgz') -Destination dist/npm/tarballs/ -Force
node bindings/node/npm/verify.mjs dist/npm/tarballs node
node bindings/node/npm/verify.mjs dist/npm/tarballs bun
node bindings/node/npm/verify.mjs dist/npm/tarballs deno
```

### Windows ARM64

```powershell
node scripts/build-artifacts.mjs win32-arm64-msvc
node bindings/node/npm/pack.mjs dist/npm win32-arm64-msvc
Copy-Item -LiteralPath (Join-Path $env:RUNNER_TEMP 'hugr-fabric-0.1.0.tgz') -Destination dist/npm/tarballs/ -Force
node bindings/node/npm/verify.mjs dist/npm/tarballs node
node bindings/node/npm/verify.mjs dist/npm/tarballs bun
node bindings/node/npm/verify.mjs dist/npm/tarballs deno
```

Ordinary Windows Cargo builds use the in-box ConPTY. For a source-only experiment, opt into
`--features fabric-supervisor/vendor-conpty` and place the verified `conpty.dll` and `OpenConsole.exe` next to the
supervisor executable. Create npm packages through the signed distribution stage above.

## Build (always with an explicit `--target`, so the files land in `target/<triple>/release/`)

```sh
# macOS (Intel builds both; arm64 cross-compiles, it only runs on an Apple-silicon Mac)
rustup target add x86_64-apple-darwin aarch64-apple-darwin
cargo build --release -p hugr-fabric-node -p fabric-supervisor -p fabric-service --target x86_64-apple-darwin
cargo build --release -p hugr-fabric-node -p fabric-supervisor -p fabric-service --target aarch64-apple-darwin

# Windows source builds, on the matching native toolchain
cargo build --release -p hugr-fabric-node -p fabric-supervisor -p fabric-service --target x86_64-pc-windows-msvc
cargo build --release -p hugr-fabric-node -p fabric-supervisor -p fabric-service --target aarch64-pc-windows-msvc

# Linux musl, inside Alpine on a host of that CPU: the supervisor static (the default), then the addon with -crt-static
# (only for it: it must never reach the supervisor, so it is not in .cargo/config.toml)
docker run --rm -v "$PWD":/w -w /w rust:1-alpine sh -euc 'apk add --no-cache gcc musl-dev >/dev/null; rustup toolchain install
cargo build --release -p fabric-supervisor -p fabric-service --target x86_64-unknown-linux-musl
  RUSTFLAGS="-C target-feature=-crt-static" cargo build --release -p hugr-fabric-node --target x86_64-unknown-linux-musl'

# Linux, from macOS or Linux with zig and cargo-zigbuild (the `.2.17` is the glibc floor; measured: GLIBC_2.17)
rustup target add x86_64-unknown-linux-gnu aarch64-unknown-linux-gnu x86_64-unknown-linux-musl aarch64-unknown-linux-musl
cargo zigbuild --release -p hugr-fabric-node --target x86_64-unknown-linux-gnu.2.17
cargo zigbuild --release -p fabric-supervisor -p fabric-service --target x86_64-unknown-linux-musl
# aarch64: zig 0.16 with cargo-zigbuild 0.19.8 rejects `-Wl,--fix-cortex-a53-843419`, which rustc passes. A linker
# wrapper drops it (not needed once the tools accept the flag; then use `cargo zigbuild` as above):
printf '%s\n' '#!/bin/bash' 'a=(); for x in "$@"; do [ "$x" = "-Wl,--fix-cortex-a53-843419" ] || a+=("$x"); done' \
  'exec cargo-zigbuild zig cc -- -g -target "$ZIGTARGET" "${a[@]}"' > /tmp/zigcc && chmod +x /tmp/zigcc
ZIGTARGET=aarch64-linux-gnu.2.17 CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER=/tmp/zigcc \
  cargo build --release -p hugr-fabric-node --target aarch64-unknown-linux-gnu
ZIGTARGET=aarch64-linux-musl CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER=/tmp/zigcc \
  cargo build --release -p fabric-supervisor -p fabric-service --target aarch64-unknown-linux-musl
```

## Pack and prove

```sh
node bindings/node/npm/pack.mjs dist/npm [id ...]    # all eight, or only those named; writes dist/npm/tarballs/*.tgz
node bindings/node/npm/verify.mjs dist/npm/tarballs node|bun|deno   # K9 on the platform it runs on
```

On POSIX, `pack.mjs` reads `target/<triple>/release` (`CARGO_TARGET_DIR` moves it). The
[Windows distribution](#windows-signed-distribution) uses the verified stage in `dist/omni/<id>`. Packaging checks
the native format and CPU, static Linux executables, exact tarball file lists, POSIX executable modes, and the
absence of lifecycle scripts. Pack Linux and macOS packages on POSIX to preserve the execute bit. The main manifest
at `bindings/node/npm/package.json` lists all eight platform packages at its own version. Bump the checkout version and all nine
public package versions together when the version changes; the packer rejects metadata drift. Building a
subset qualifies those targets. Publication requires all eight platform packages.

`verify.mjs` serves the tarballs from a localhost registry, installs `hugr-fabric` into an empty project with npm,
`bun install` or `deno install` (empty cache, no `HUGR_FABRIC_*` variable), checks the matching native package and its
supervisor/service with no lifecycle scripts, and rejects incompatible OS/CPU packages. Bun and Deno may install
the same-CPU Linux package for the other libc because they do not filter `libc`; the loader still selects the host's
ABI. Registry-fixture metadata for other targets is not evidence for their binaries. The verifier runs
`bindings/node/examples/quickstart.ts` as written (Node: through `tsc`, which also types it against the installed
`index.d.ts`; Deno with `--allow-ffi --allow-env --allow-read`). Install and quickstart must each finish in 30 s.
With `node` it also checks the loader's messages for an unsupported platform and for a missing platform package.
`HUGR_BUN` / `HUGR_DENO` name the launcher (`npx -y bun@1`, `npx -y deno@2`) when the tool is not on the PATH.

## Installed SDK acceptance (candidate Linux lane)

The candidate lane sets `HUGR_SDK_PROOF=1` for `verify.mjs`, which calls `scripts/sdk-ci.mjs` with the same installed
consumer. Its cases live in `qa/installed-sdk/{acceptance.mjs,fixture.py,identity.mjs}`. They cover a finite command,
output, typed spawn failure, timeout, streaming and tree stop, and the documented PTY path. Common cases run in
Node, Bun and Deno on glibc, and Node/Bun on musl. Verbatim standalone-guide blocks run in Node 22; those guide
cases are explicitly N/A for Bun and Deno. Python 3 is used only by the QA fixture and process-identity oracle;
it is not an installed product dependency.

This is a qualification path, not a PASS declaration. Retain the SDK receipt with the existing K9 receipt and
exact tarball hashes. A missing, incomplete or failed assertion remains open. The SDK proof does not activate the
service or qualify managed sessions; those have separate acceptance paths below.

## Installed service acceptance (Linux only)

Orchestra's `omni-service.yml` runs two Ubuntu 24.04 jobs: the native fast gate and the installed Linux x64 consumer.
The consumer job builds the three binaries, rejects wrong CPU/empty mutations, packs npm tarballs, then runs K9
with `HUGR_SERVICE_PROOF=1`. This additionally calls `scripts/service-ci.mjs` in GitHub Actions.

The service proof runs as the existing unprivileged Actions user on a disposable runner, with a private temporary
consumer/state directory and the account's real home for service registration. It first requires the Fabric unit and
plist to be absent. From the installed package it checks independent process discovery, identity mismatch rejection, one identified signal, daemon
restart, idempotent install, and uninstall that preserves an independent process and existing state data. Its
consumer directory contains spaces and literal `$`/`%` characters. If the harness starts the user manager, it first
checks that the Actions process is outside that manager's cgroup. It restores the original manager/linger state
and removes only its temporary consumer and product unit. It never creates accounts or changes existing file
permissions. The product installer does not enable linger.

Only completed assertions produce `dist/npm/proofs/linux-x64-gnu-service.json`. Build and K9 receipts accompany
the tarballs; those files are CI artifacts, not published packages. The workflow provides no macOS/Windows service
qualification. A pending or failed run is not a passing proof.

## Installed automatic-session acceptance (Linux x64 glibc only)

`HUGR_SESSION_PROOF=1` through `verify.mjs` calls `scripts/session-ci.mjs` after K9. This proof requires GitHub Actions,
the existing ordinary runner user, an **already active** systemd user manager, Linux cgroup v2/systemd >=254, and
the pinned agent fixture environment supplied by `HUGR_SESSION_AGENT_PYTHON`. Unlike the observer proof's optional
manager setup, the session harness does not provision a missing manager.

The harness copies the installed consumer into a private path containing spaces and literal `$`/`%` characters,
checks the installed service/CLI identity against the K9 artifacts, and runs 14 scenarios from `qa/session-installed`.
The receipt at `dist/npm/proofs/linux-x64-gnu-session.json` includes package identity, CLI/native hashes, case
results and cleanup. The pre-existing user manager must remain active, and temporary files are removed only
after confirmed cleanup. Failures remain failed receipts; they are never converted to skipped successes.

The [session baseline receipt](../../../docs/evidence/session-2026-12-02/README.md) identifies the source and
artifacts qualified in that run. It does not qualify a different candidate automatically, other native targets,
the full installed SDK matrix or product K4. The candidate's K4 path is `scripts/k4-ci.mjs`, with raw measurements
and hashes in `qa/out/k4-ci/receipt.json`; the fast gate's echo-supervisor check measures a different boundary.

## Docker (Linux run of K9; build the Linux packages first, as above, into `target/`)

```sh
node bindings/node/npm/pack.mjs dist linux-x64-gnu linux-arm64-gnu
docker run --rm --platform linux/amd64 -v "$PWD":/w:ro -w /w node:22-bookworm-slim sh -c '
  apt-get update -qq && apt-get install -y -qq git >/dev/null &&
  for rt in node bun deno; do HUGR_BUN="npx -y bun@1" HUGR_DENO="npx -y deno@2" node bindings/node/npm/verify.mjs dist/tarballs $rt || exit 1; done'
# arm64 (emulated on an Intel host): the same with --platform linux/arm64

# musl: the same under Alpine, with npm and Bun (Deno has no musl build)
node bindings/node/npm/pack.mjs dist linux-x64-musl
docker run --rm -v "$PWD":/w -w /w node:22-alpine sh -euc 'apk add --no-cache git tar >/dev/null
  for rt in node bun; do HUGR_BUN="npx -y bun@1" node bindings/node/npm/verify.mjs dist/tarballs $rt; done'
```

## CI (`scripts/ci.mjs --release` runs these; the commands by hand)

```sh
# Linux: the musl supervisor release is already built. The addon is the one that ships: built with zig at the
# glibc 2.17 floor (never natively against the image's glibc 2.39), its floor checked, then installed and run.
pip install --user ziglang && cargo install --locked cargo-zigbuild
cargo zigbuild --release -p hugr-fabric-node --target x86_64-unknown-linux-gnu.2.17
F=$(objdump -T target/x86_64-unknown-linux-gnu/release/libhugr_fabric_node.so | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1)
[ "$F" = GLIBC_2.17 ] || { echo "the addon needs $F, above the 2.17 floor"; exit 1; }
node bindings/node/npm/pack.mjs dist linux-x64-gnu
for rt in node bun deno; do HUGR_BUN="npx -y bun@1" HUGR_DENO="npx -y deno@2" node bindings/node/npm/verify.mjs dist/tarballs $rt; done

# macOS (whatever its CPU is)
T=$(rustc -vV | sed -n 's/^host: //p'); case "$T" in aarch64*) ID=darwin-arm64;; *) ID=darwin-x64;; esac
cargo build --release -p hugr-fabric-node -p fabric-supervisor -p fabric-service --target "$T"
node bindings/node/npm/pack.mjs dist "$ID"
for rt in node bun deno; do HUGR_BUN="npx -y bun@1" HUGR_DENO="npx -y deno@2" node bindings/node/npm/verify.mjs dist/tarballs $rt; done
```

For Windows CI, use the [signed distribution recipes](#windows-signed-distribution) on each native CPU.

## Release (W21)

Complete the [candidate runbook](../../../RELEASING.md), including public registry observations and separately
verified publisher authority, before the owner's publication step. A registry 404 does not reserve a name or
identify its publisher. Keep the version and eight-package contract unchanged while preparation is incomplete.

After approval for the exact release, publish the eight platform packages first and `hugr-fabric` last: Deno reads
the packument of every optional dependency and fails on one that does not exist yet. Retain the qualified tarballs
and receipts; the candidate Linux workflow does not upload to npm or create release tags.
