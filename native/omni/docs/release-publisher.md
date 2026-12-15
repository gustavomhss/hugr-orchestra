# npm publisher preparation

**Blocked pending Fabric qualification and npm authority verification.**

The [Omni content lock](evidence/releases/0.1.0/scoped-release-lock.json) only describes previously built Omni bytes.
Use [RELEASING.md](../RELEASING.md) to qualify all nine Fabric packages. The manual publisher requires a new
`hugr-fabric/npm-content-lock@1` manifest with status `locked` at
`docs/evidence/releases/hugr-fabric/0.1.0/scoped-release-lock.json` and its own adjacent Windows reconstruction
recipe. Neither exists yet. The workflow cannot reuse Omni approvals, recipes or release bindings.

## Publishing identity

The main manifest names `git+https://github.com/gustavomhss/hugr-fabric.git` in `repository.url`.
`bindings/node/npm/pack.mjs` copies that repository metadata into each native package. Preserve that identity
for the standalone distribution and prepare the following route:

| Field | Prepared value | Current state |
| --- | --- | --- |
| Source of changes | `gustavomhss/hugr-orchestra`, `native/omni` | Canonical source |
| Publishing repository | `gustavomhss/hugr-fabric` | Matches package repository metadata |
| Source workflow | `native/omni/.github/workflows/publish.yml` | GitHub Actions manual dispatch |
| Mirrored workflow | `.github/workflows/publish.yml` | Canonical mirror sync |
| npm provider | GitHub Actions | NOT_VERIFIED |
| npm GitHub owner/repository fields | `gustavomhss` / `hugr-fabric` | NOT_VERIFIED on npm |
| npm workflow filename field | `publish.yml` | NOT_VERIFIED on npm |
| npm account and package authority | `gmhs` | NOT_VERIFIED for the nine Fabric names |
| GitHub environment | `npm-release` | Verify required reviewer and disabled administrator bypass |

The mirror receives the publisher through the existing Orchestra sync. `publish.yml` reads
`FABRIC_RELEASE_SOURCE_BINDING` in the protected environment. Its JSON holds `content_lock_sha256`,
`canonical_commit`, `mirror_commit` and `mirror_tree`, verified after integration. Preserve the content lock
byte for byte. Set the separate `FABRIC_APPROVED_RELEASE_LOCK_SHA256` only after the exact release is approved.
The canonical Actions ZIPs require an Actions-read credential in `OMNI_ARTIFACTS_READ_TOKEN`. The publisher
retrieves seven archives unchanged and reproduces the two revised tarballs with the pinned recipe and Node
22.17.1, verifying all nine hashes before staging. Refresh the evidence transport if the GitHub artifacts expire.

The [npm trusted-publishing documentation][TP] requires the publishing GitHub repository to match package
repository metadata, an exact workflow identity, a supported hosted runner and OIDC permission
`id-token: write`. Its documented minimums are npm 11.5.1 and Node 22.14.0 for this publishing route.
Record the actual runner and CLI versions; these are publisher requirements, not new product engine limits.
Saving a trusted-publisher configuration does not validate its operation. The documentation checked on
2026-12-03 requires its first successful publish within two days; reconfirm that validity window before setup.

Publishing from Orchestra instead would require an explicit metadata decision and new matching tarballs;
the existing candidate cannot silently acquire a different repository identity.

## Evidence to prepare before account configuration

Keep one release record with the following information. An empty field, inaccessible account setting or
unperformed check stays **NOT_VERIFIED**; a public registry 404 does not establish authority.

| Record | Required evidence |
| --- | --- |
| Candidate | Exact version, canonical commit/tree and qualified source identities |
| Mirror | Mirror commit/root tree, matching canonical subtree, `Orchestra-Commit` trailer and successful run |
| Artifacts | Nine filenames, sizes, SHA-256 hashes, shipped binary hashes, file lists and executable modes |
| Qualification | Run/job and target/runtime receipts required by W14, W21 and WP-H, including full QA and K4 |
| Registry observation | Observation time and candidate-version existence for each of the nine names |
| npm account | Intended account name and evidence that it is the account authorized for this release |
| Package authority | Per-name authority to create or publish, with its verification source and time |
| Trusted publisher | Per-package provider, GitHub owner/repository, workflow filename, optional environment and allowed action |
| Approval | Owner approval identifying the exact version, tarballs and material limitations |

Account identity and workflow authorization are distinct. An account login or `npm whoami` alone does not
verify the OIDC publisher. GitHub repository ownership, local credentials and public npm metadata also do not
prove permission to publish all nine names. Keep credentials and token values out of the record.

For names absent from the public registry, the first-publication setup remains an explicit unresolved account
step until its supported route and authority are established. npm tracks
[initial OIDC publication for new names](https://github.com/npm/cli/issues/8544). The nine names in the
Linux receipt returned public 404 at observation time. Reconfirm their state and agree the authorized
bootstrap route with the owner before configuring per-package trust.

The final scoped inventory already has nine public placeholders. During the authorized release window, use
the exact package names in `scoped-release-lock.json` and check each package with `npm trust list <name>`.
For each missing configuration, run `npm trust github <name> --repo gustavomhss/hugr-fabric --file publish.yml
--env npm-release --allow-stage-publish --yes` using npm 11.21.3. A maintainer completes the npm 2FA prompt
and reads back the saved configuration. The workflow is authorized to stage only. Keep the deployment
environment's approval digest unset during npm configuration. [npm trust CLI](https://docs.npmjs.com/cli/v11/commands/npm-trust/)

## Account setup and publication window

After the complete candidate and its exact publication are approved:

1. Reconcile current registry state with the frozen candidate. Resolve a name/version collision before any
   upload; preserve already published bytes if resuming an interrupted release.
2. Have the authorized npm account establish the required package access and trusted publisher entries for
   the nine names. Record the actual fields and allowed publishing action. Configure this in the release
   window, after the matching workflow exists. The entries remain unverified until the supported checks and
   eventual publishing results establish what works.
3. Make the future workflow consume the approved tarballs and verify their hashes, source/mirror identity and
   complete qualification record before upload. Do not rebuild or repack different bytes under the approval.
   W21 requires trusted publishing without a long-lived npm token.
4. Publish the eight native packages. Confirm all eight required name/version pairs and compare the downloaded
   registry tarballs with their approved hashes. Record registry integrity metadata separately.
5. Publish `hugr-fabric` only after all eight native packages are available. Retain its publication result and
   verify its registry bytes against the approved main tarball.
6. Run the authorized registry installation smoke. Retain per-target/runtime results and exact package
   versions, then follow the canonical tag procedure in RELEASING.md. Tagging and native multi-OS execution
   require their applicable authorization; this Linux preparation does not grant it.

The [npm staging documentation][STAGE] says a first stage for an absent name creates a public
`0.0.0-stage` placeholder; approval of the staged version then publishes its contents. Staging is therefore
a registry mutation, not a dry-run for this preparation. A staged publication route needs its own explicit
inclusion in the approved release procedure; this document does not introduce it.

If any upload fails or has an uncertain outcome, inspect the registry's exact name/version and tarball identity
before resuming. Keep the approved files unchanged. The record distinguishes intended configuration,
verified account authority, successful upload and successful post-publication qualification.

## Completion states

- **Prepared:** this procedure and a future workflow design identify the intended route.
- **Configured:** actual npm/workflow entries are recorded; configuration alone is not a successful publish.
- **Published:** all nine approved package versions and bytes are confirmed in the registry.
- **Release complete:** required post-publication smoke, canonical tag/mirror evidence and the release record
  meet W21. Missing native-platform qualification or publisher authority keeps the full candidate partial.

[TP]: https://docs.npmjs.com/trusted-publishers/
[STAGE]: https://docs.npmjs.com/staged-publishing/
