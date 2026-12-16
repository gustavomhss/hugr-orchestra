---
name: omni-release
description: "Procedure for releasing hugr-omni - bumping one version across the Rust workspace, the npm main package, its platform optionalDependencies and the plugin manifest; the --release gate and the release workflow that builds and proves each platform package on its own OS and CPU; pack and verify; publishing the platform packages first and hugr-omni last, only after the owner's explicit yes; the K4 note; the GitHub mirror; and adding a build target. Use when preparing or cutting an omni release, bumping its version, publishing to npm, touching release.yml, pack.mjs or verify.mjs, adding a platform target, or when asked about the gustavomhss/hugr-omni mirror."
---

# Releasing hugr-omni

A release is one version for every artifact, proven per platform before anything is published. Publishing is
**owner-gated**: finish the reviewable candidate before requesting approval for its publication. Follow
[RELEASING.md](../../RELEASING.md) and [the npm packaging notes](../../bindings/node/npm/README.md).
[ADR-0004](../../docs/adr/0004-packaging.md) preserves the historical spike; its five-target matrix is not the
current eight-package contract. The current state and owner decisions are in [HANDOFF.md](../../HANDOFF.md).

The [0.1.0 release record](../../docs/evidence/releases/0.1.0/current.md) confirms publication.
The owner resolved K4 as advisory solely for that locked version. Keep its inconclusive result.
The remaining procedure applies to future releases. Do not run local
builds, tests or formatters, dispatch macOS/Windows jobs, activate the user's host, publish packages or push release
tags as part of this preparation. Linux receipts cannot qualify other operating systems or establish npm publisher
identity. Preserve all eight native optional packages even when a qualification run builds a subset.

## When to use

- Preparing or cutting a release, or bumping the version.
- Publishing to npm, or answering "can we publish?".
- Changing `.github/workflows/release.yml`, `bindings/node/npm/pack.mjs` or `verify.mjs`.
- Adding a build target. Read [references/new-target.md](references/new-target.md).
- Anything about the GitHub repository `gustavomhss/hugr-omni`. Read [references/mirror.md](references/mirror.md).

## When not to use

- Ordinary gate runs: use the `omni-gates` skill.
- Changing the API or the protocol: use the `omni-core-change` skill. A release ships what is already merged.

## 1. Preconditions

- `conformance/pending.txt` lists no item, and matching receipts prove the required contract items. An empty
  pending list alone is not a passing gate.
- [GUARANTEES.md](../../GUARANTEES.md) states, per OS, only what has evidence (INV-09). Rows still "planned" are not
  promised.
- The integration plan's owner decision O8 holds: publish only after WP-H (the H2 to H5 fixes would otherwise ship)
  ([plan §5](../../docs/orchestra-integration.md#5-owner-decisions)).
- **K4** (time to PID and observed exit against the standard library, at most 1.25 times, or at most 0.3 ms more) is judged on quiet
  CI release builds, with Linux as the reference. The historical loaded-macOS figure (about +0.7 ms) and the fast
  gate's echo-supervisor roundtrip are not this product measurement. The candidate's `scripts/k4-ci.mjs` receipt
  must identify the real release artifacts and raw measurements. If the CI figure misses the target, that is a
  decision for the owner, not a waiver the agent grants.
- Check the nine package names and the candidate version against the public npm registry, then separately verify
  the intended publisher's authority. A public 404 or an unindexed search result does not prove ownership or reserve
  a name. Do not infer npm access from GitHub ownership.

## 2. Bump the version, everywhere at once

Keep one version for all artifacts. Never reuse the published 0.1.0 version. If a release
version change is needed, change it in:

- `Cargo.toml` (`[workspace.package] version`) and the workspace crate versions in `Cargo.lock`. The crates inherit
  the manifest version; retain and verify the lockfile update produced by the authorized CI build.
- `bindings/node/package.json`: the private checkout's `version`; `bindings/node/npm/package.json`: the public
  `version` **and** the eight `optionalDependencies`. `pack.mjs` checks that metadata agrees between the manifests
  apart from the checkout's `private` field and the public dependency map, then checks all eight platform versions.
- `.claude-plugin/plugin.json`: `version` pins the skills plugin to it.

Then search for the old version string, preserving historical receipts, and rebuild the candidate. Never reuse
receipts for a different source or package version without proving the relevant artifacts are identical.

## 3. Prove it

- Use the candidate lane at Orchestra `.github/workflows/omni-release-linux.yml`, described in
  [RELEASING.md](../../RELEASING.md). It reuses `scripts/build-artifacts.mjs`, `bindings/node/npm/pack.mjs` and
  `verify.mjs`. Its existence is not a PASS; retain the exact run, source, hashes and completed assertions. Consult the
  [release qualification report](../../docs/evidence/release-2026-12-03/README.md) for observed results and remaining gates.
- Run the applicable `node scripts/ci.mjs --release` checks in authorized CI. Keep the product K4 receipt from
  `node scripts/k4-ci.mjs` separate from the fast transport check. The installed SDK proof is
  `HUGR_SDK_PROOF=1` through `verify.mjs`, which calls `scripts/sdk-ci.mjs` in the clean consumer.
- Orchestra's existing `omni-artifacts.yml` and the mirror's `release.yml` build the eight platform packages on
  their own OS and CPU and run K9 with npm, Bun and Deno (npm/Bun only for musl). Both have multi-OS matrices;
  do not dispatch them under a Linux-only authorization. Recover applicable receipts or keep those targets open.
- Preserve tarballs, build/installation receipts, exact file manifests and executable modes. Take the reviewed
  `hugr-omni-<version>.tgz` from a POSIX job; Windows cannot keep the execute bit. Selecting one target for
  `pack.mjs` qualifies that target only and does not reduce the main package's eight optional dependencies.

## 4. Publish (owner-gated)

**Publication requires the owner's explicit approval for this exact release and a verified npm publisher.**
Prepare the complete version, package names, tarball hashes, CI receipts and remaining limitations first. Honor
approval already given for that exact release; otherwise request it at this final step. Approval for preparation
or for another version does not authorize publication.

After the yes:

1. Publish the **platform packages first**: `hugr-omni-linux-x64-gnu`, `hugr-omni-linux-arm64-gnu`,
   `hugr-omni-linux-x64-musl`, `hugr-omni-linux-arm64-musl`, `hugr-omni-darwin-arm64`, `hugr-omni-darwin-x64`,
   `@gmhs/hugr-omni-win32-x64-msvc` and `hugr-omni-win32-arm64-msvc` (plus any target added since).
2. Publish **`hugr-omni` last.** Deno reads the packument of every optional dependency, and fails on one that does
   not exist yet.
3. The first publish ends the pre-release state. Remove the `PRE_RELEASE_INSTALL` exception from
   `scripts/readme-check/blocks.mjs`, and the pre-release notice from the README. The install lines then run in
   `--release` like any other block.
4. Tag the release on the source of truth (Orchestra `native/omni`), never on the mirror
   ([references/mirror.md](references/mirror.md)).

## Checklist

- `pending.txt` is empty, required receipts are present, and GUARANTEES holds only proven rows.
- The version is the same in the Cargo workspace/lockfile, both package manifests (with all eight optional dependencies in `npm/package.json`)
  and `plugin.json`.
- Release checks have applicable evidence for all three OSes, and every native platform/runtime is qualified.
  Missing macOS/Windows receipts stay open after a Linux-only campaign.
- Product K4, WP-H, registry version/publisher identity and canonical-to-mirror tree equality are resolved.
- The exact nine tarballs, their hashes and supporting receipts are frozen for review.
- The owner said yes to this release.
- Platform packages were published before `hugr-omni`. `PRE_RELEASE_INSTALL` is gone after the first publish.
