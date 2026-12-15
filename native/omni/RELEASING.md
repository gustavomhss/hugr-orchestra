# Preparing a hugr-fabric release

**HuGR - Fabric is unqualified and unpublished.** The [migration notes](docs/migration.md) explain the package and binary changes.
All historical Omni measurements, package archives, release locks and approvals apply only to their original sources.
Build fresh Fabric artifacts and qualify them on every required target before considering a release.

The current source version is **`0.1.0`, a candidate**. This runbook prepares a reviewable release; it does not
publish packages, reserve npm names or create tags. All nine packages retain the same version and the main
manifest retains its eight native optional dependencies.

The canonical source is Orchestra `native/omni`. The public `gustavomhss/hugr-fabric` repository is its read-only
mirror. Follow [the mirror procedure](skills/fabric-release/references/mirror.md); change and review source in
Orchestra, then use the existing mirror workflow. [HANDOFF.md](HANDOFF.md) records current state, while
[CHANGELOG.md](CHANGELOG.md) describes candidate behavior for users.
The [publisher procedure](docs/release-publisher.md) fixes the intended publishing repository and the evidence
needed for npm authority. That procedure is prepared; publisher authority and configuration remain **NOT_VERIFIED**.

## 1. Establish the candidate and registry state

Record the canonical commit SHA, the `native/omni` tree SHA and the intended version. Check consistency across
`Cargo.toml`, workspace crate entries in `Cargo.lock`, the private `bindings/node/package.json`, the public
`bindings/node/npm/package.json` and its eight `optionalDependencies`, and `.claude-plugin/plugin.json`.
The packer requires the two manifests' metadata to agree apart from private/source and public dependencies.
Keep `0.1.0` until a version change is needed; if it
changes, rebuild the candidate and collect matching receipts.

The inventory is fixed:

| Package | Target | Required installed runtimes |
| --- | --- | --- |
| `hugr-fabric` | JavaScript SDK, declarations and CLI | With each matching native package |
| `hugr-fabric-linux-x64-gnu` | Linux x64, glibc | Node, Bun, Deno |
| `hugr-fabric-linux-arm64-gnu` | Linux arm64, glibc | Node, Bun, Deno |
| `hugr-fabric-linux-x64-musl` | Linux x64, musl | Node, Bun; Deno N/A |
| `hugr-fabric-linux-arm64-musl` | Linux arm64, musl | Node, Bun; Deno N/A |
| `hugr-fabric-darwin-arm64` | macOS arm64 | Node, Bun, Deno |
| `hugr-fabric-darwin-x64` | macOS x64 | Node, Bun, Deno |
| `@gmhs/hugr-fabric-win32-x64-msvc` | Windows x64 | Node, Bun, Deno |
| `hugr-fabric-win32-arm64-msvc` | Windows arm64 | Node, Bun, Deno |

This is the distribution contract, not a table of newly passing targets. Python and crates.io distribution remain
outside the v0.1 release. The Python used by Linux acceptance fixtures is a QA dependency only.

The Linux qualification job should retain public npm registry observations for all nine names: request URL,
observation time, HTTP status, candidate-version existence, and public maintainers when returned. A transport
error or unexpected response is `UNKNOWN`; HTTP 404 means public metadata was absent at that instant. Neither
404 nor a missing search result establishes ownership, reserves the name or proves that an account can publish.

Separately verify the intended npm publisher and its authority for every package. GitHub ownership and a green
CI run are insufficient. Do not put credentials in receipts or probe logs. If any candidate name/version already
exists, resolve the collision before freezing artifacts; npm does not permit reuse of a published name/version,
even after unpublish. See the official [npm publish rules](https://docs.npmjs.com/commands/npm-publish/) and
[search limitations](https://docs.npmjs.com/searching-for-and-choosing-packages-to-download/).

## 2. Qualify the permitted Linux work

The candidate lane is Orchestra
[`.github/workflows/omni-release-linux.yml`](https://github.com/gustavomhss/hugr-orchestra/blob/dev/.github/workflows/omni-release-linux.yml).
Use its exact checkout SHA and record the run/job URLs. Its presence, dispatch or pending status does not qualify
the candidate. Completed assertions and retained receipts establish what passed. The historical
[Omni Linux contracts/full-workload report](docs/evidence/qualification-2026-12-03/README.md) tracks source suites,
installed consumers, original K4 and full QA against exact candidate receipts. The
[previous release report](docs/evidence/release-2026-12-03/README.md) retains its own baseline source and results.

### Historical Omni results

**Corrected Linux candidate ef927b0 PASS.** The [original report](docs/evidence/qualification-2026-12-03/runs/ef927b0/README.md)
retains the six Linux gate results and the exact nine-tarball K9 matrix. Native product qualification and merge
remain blocked. [Native recovery controls](docs/evidence/qualification-2026-12-03/runs/ef927b0/native-recovery.md)
record the causes and scoped evidence. r23 below retains its historical verdict.

**Final-head r23 K4 FAIL:** [run 47202778615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615) measured Rust time to PID at
492.515 µs against the original 467.452 µs limit. The subsequent x64 glibc packaging,
installed SDK and executed documentation were NOT_RUN. Canonical integration is blocked.

**Linux candidate r22 PASS:** source `eaef44988c90092278da85c0a33ea86c9eb4946c` passed all six jobs in
[run 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799). Its original 51-stage release gate covered codec and GNU/musl signal controls, K4,
pack, installed SDK and executed documentation. The [qualification report](docs/evidence/qualification-2026-12-03/README.md)
retains the raw receipts, hashes and five Linux tarball file manifests. It also preserves r19 PASS,
r20 Rust PID K4 FAIL and r21 rustfmt FAIL with K4 NOT_RUN, each on its original source.

A documentation/evidence head requires its own applicable Linux checks. [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843)
records canonical integration and exact mirror identity separately from runtime receipts.

### Fabric candidate

Coordinate CI for Linux, macOS arm64/x64 and Windows arm64/x64 with the release owner. Keep gates and runtime
receipts tied to the exact source and runner. The native `omni-artifacts.yml` qualification opt-in includes K9,
the source contracts, WP-H checks and the original QA and K4 workloads. It uses one main tarball packed on POSIX
and verifies those same bytes on all native runners. Product execution remains in hosted CI. Publication,
staging, tags and activation are separate operations.

Reuse the existing build and package path on the native Linux OS/CPU/ABI:

1. `scripts/build-artifacts.mjs` builds the addon, supervisor and service, checks format/CPU/ABI and records source
   identity and binary hashes. Linux supervisor/service executables are static musl binaries; glibc addons retain
   the declared 2.17 floor, and musl addons run with a real musl runtime.
2. `bindings/node/npm/pack.mjs` packs the target and main package, preserving the full eight-dependency manifest.
   It checks the exact file lists, executable modes, versions and absence of lifecycle scripts.
3. `bindings/node/npm/verify.mjs` installs the identified tarballs into a clean external consumer through a
   localhost registry. It records native/runtime identity, tarball and binary hashes, and K9 assertions. Node,
   Bun and Deno are separate runtime rows; Deno on musl is explicitly N/A.
4. The installed SDK path uses `HUGR_SDK_PROOF=1` through `verify.mjs`, calling `scripts/sdk-ci.mjs`.
   Cases in `qa/installed-sdk/{acceptance.mjs,fixture.py,identity.mjs}` exercise finite output, typed spawn failure,
   timeout, streaming/tree stop and PTY behavior from that installed package. Common cases apply to Node/Bun/Deno;
   literal standalone-guide blocks run on Node 22 and are N/A for Bun/Deno. Retain the independent process-identity
   observations used to prove tree absence.

The additional source-contract lanes use `scripts/contracts-ci.mjs` on native arm64 glibc and x64/arm64 musl.
Retain each runtime receipt, aggregate, exact source-input hashes and raw suite output. Their Rust tests link
the recorded core build; their JavaScript runners use the staged release addon and supervisor. Node 24
source-contract coverage is separate from installed Node 22 acceptance; Deno remains N/A on musl.

Cross compilation or emulation does not qualify a native release row. Metadata stubs for other platforms in the
localhost fixture registry are not their binary receipts. Selecting a subset of IDs for a Linux run does not
authorize reducing the main manifest or publishing it before all eight native packages exist at that version.

Keep the build receipts, K9/SDK receipts, tarballs and file manifests together. `build-artifacts.mjs` normally
writes `dist/omni/<id>/proof.json`; packing under `dist/npm` places verification receipts in `dist/npm/proofs`.
Take the final main tarball from a POSIX job so its CLI executable mode is preserved. If jobs produce different
main tarball hashes, explain and resolve the difference before selecting the release artifact.

## 3. Resolve release gates without widening claims

Run the applicable `scripts/ci.mjs --release` checks in the authorized CI lane. An empty
`conformance/pending.txt` is a source condition, not proof that all contract checks ran. Keep WP-H reconciliation,
per-platform guarantees and the full runtime/artifact matrix tied to their actual receipts.

The product K4 path is `node scripts/k4-ci.mjs`. It requires the real release supervisor, addon and QA
crate; retain `qa/out/k4-ci/receipt.json`, its raw records and artifact hashes. The Linux reference threshold is
at most **1.25 times the standard library or 0.3 ms extra**, applied to both time-to-PID and observed exit. The fast gate's echo-supervisor roundtrip
is a transport measurement and does not close this requirement. The historical loaded-macOS measurement does
not replace a quiet Linux release measurement. A failing K4 value requires an owner decision; do not invent a waiver.

Full Linux x64 glibc workloads use the existing `scripts/qa-ci.mjs` wrapper. Qualification requires all 20
full invocations and all 20 negative-control invocations, the five applicable interactive programs, QA-A..E
and K6's 1,000-task soaks. Retain full and negative outputs separately and apply the unchanged judge,
thresholds and coverage checks. The negative phase must fail specifically because it detected the ten
deliberately injected Fabric orphans; unrelated failures cannot satisfy it. Full QA does not replace original
K4, K8 Windows parity, other CPU/libc workload evidence or native macOS/Windows qualification.

The observer and automatic Bash sessions have separate installed acceptance:

| Path | Boundary | Receipt scope |
| --- | --- | --- |
| `HUGR_SERVICE_PROOF=1` → `scripts/service-ci.mjs` | Installed observer, registration, discovery, identity-checked signalling and uninstall | Linux observer behavior |
| `HUGR_SESSION_PROOF=1` → `scripts/session-ci.mjs` | Installed automatic-session product, ordinary user and existing active systemd manager | Linux x64 glibc, the 14 recorded scenarios |
| `HUGR_SDK_PROOF=1` → `scripts/sdk-ci.mjs` | SDK calls from the clean installed consumer | The recorded target/runtime and exercised cases |

These paths do not substitute for one another or for K4. The existing
[observer receipt](docs/evidence/service-2026-12-02/README.md) and
[automatic-session receipt](docs/evidence/session-2026-12-02/README.md) identify prior qualified sources and
artifacts. Reusing one requires an explicit match to the candidate's relevant artifact hashes and tested promise.
The 14 installed Bash-session scenarios retain source `1a0139b2e87d38dec9f808deb6aa1ea4f3f38510` and its
artifact identity. The current SDK/release lane does not set `HUGR_SESSION_PROOF=1`; it does not rerun that receipt.
No Linux result qualifies macOS/Windows service activation or the rest of the eight-package release by implication.

Update [GUARANTEES.md](GUARANTEES.md), the consumer README in `bindings/node/README.md` and user-facing guides to
match the evidence. That consumer README is the one packed into `hugr-fabric`. Keep the observer, Linux Bash session
boundary and SDK guarantees distinct: installing a tarball does not activate the service, and the Bash integration
does not intercept every process on the machine.

## 4. Freeze a reviewable candidate

Preserve a durable receipt under `docs/evidence` and retain the exact tarballs separately from expiring CI logs.
At minimum the release record contains:

- Source commit/tree, version, canonical run/job URLs and exact target/OS/CPU/libc/runtime identities.
- Nine tarball filenames, SHA-256 hashes, file manifests and executable modes, plus hashes for shipped binaries.
- Results and raw evidence for required contract/release checks, installed SDK, applicable service/session claims,
  WP-H and product K4. Mark N/A with the contractual reason; missing or failed checks remain open.
- Registry observations and separately established publisher authority, with no credentials recorded.
- Canonical-to-mirror equality: canonical Fabric tree, mirror commit/tree, `Orchestra-Commit` trailer and mirror run.
- User-facing changelog and the exact qualified support/limitations presented for approval.

A candidate with only Linux evidence remains a partial release candidate for the current eight-platform
contract. Do not describe it as ready to publish while required platform/runtime, publisher or release-gate
evidence is unresolved. Preserve older receipts as history instead of rewriting their source, date or outcome.

## 5. Publish only the approved release

Finish the concrete candidate before requesting the existing owner publication approval. Present its version,
all nine package names, exact tarballs/hashes, qualification receipts and material limitations. Honor explicit
approval already given for that exact release; preparation approval alone does not authorize publication.

The publishing path must meet W21's trusted-publishing/no-long-lived-token requirement and use the verified npm
publisher. The current qualification workflows establish neither that identity nor a publishing job. Keep that
step open until its actual configuration and authority have been established.

The manifests identify `gustavomhss/hugr-fabric` as their repository. The prepared publisher route therefore runs
from that mirror, through a future `publish.yml` written at the canonical path
`native/omni/.github/workflows/publish.yml` and synchronized by the existing mirror workflow. The
[publisher procedure](docs/release-publisher.md) records the exact identity, nine-package authority checklist,
artifact checks and publication order. It adds no publishing workflow and does not claim an npm configuration.
Staging is also a registry write: for an absent package, npm staging creates a public placeholder. It is not a
preparation dry-run and requires the separately authorized publication step.

After the exact release is approved:

1. Publish the eight reviewed native tarballs first. Confirm every required native name/version is available.
2. Publish the reviewed `hugr-fabric` tarball last. Its optional-dependency contract still lists all eight packages;
   Deno resolves their packuments even when only one platform's binaries will be used.
3. Retain publication results and run the authorized clean post-publication smoke against the registry versions.
4. Tag the approved canonical release source on Orchestra `dev` as `omni-v<version>` through the documented mirror
   route. The existing workflow creates `v<version>` in the mirror. Tags are never created directly on the mirror
   or moved. This tag starts multi-OS CI, so it requires the appropriate execution scope as well as publication approval.
5. After confirmed first publication, remove `PRE_RELEASE_INSTALL` from `scripts/readme-check/blocks.mjs` and
   update pre-release install notices in a normal canonical change. Do not retroactively change the source or
   artifact identities recorded for the published release.

If publication is interrupted, inspect which exact versions reached the registry before resuming. Preserve the
approved tarballs; do not rebuild different content under an already published name/version.
