# npm publisher preparation

[0.1.0 is published](evidence/releases/0.1.0/current.md). K4 is advisory only for that locked
release. The [0.1.0 content lock](evidence/releases/0.1.0/scoped-release-lock.json)
and receipts retain their original identity. The publisher rejects that version.
[RELEASING.md](../RELEASING.md) owns qualification and approval order.

## Publishing identity

Fabric owns changes, package metadata, qualification, build artifacts and publication.
For each of the nine npm packages, verify the trusted publisher against
`gustavomhss/hugr-fabric`, workflow `publish.yml`, environment `npm-release` and the
stage-only permission. The previous repository name in npm settings needs independent
verification before the next authorized release.

## Bind a future candidate

1. Run [release.yml](../.github/workflows/release.yml) on the qualified Fabric commit.
   Retain the workflow results and hashes of every archive and tarball.
2. Review and commit `docs/evidence/releases/<version>/scoped-release-lock.json` on Fabric.
   Set `status` to `locked`, `version` to the new stable version, `source_repository` to
   `gustavomhss/hugr-fabric` and `candidate_source` to the full build commit SHA.
   List the eight native packages in [publisher order](../scripts/stage-release.py), then the
   main package. Each entry records `name`, `filename`, `bytes`, `sha256`, `artifact_id`,
   `archive_sha256`, and an `origin` with `kind` set to `retained_unchanged` and
   `archive_member` set to the exact ZIP member. Use `npm/tarballs/<filename>` in a native
   archive and the filename at the root of the shared `npm-main` archive.
3. Record the approved Fabric main commit containing that lock and its root tree.
   In the protected environment bind `OMNI_RELEASE_SOURCE_BINDING` to a JSON object with
   `fabric_commit`, `fabric_tree` and `content_lock_sha256`. Only after explicit owner approval
   of the exact candidate set `OMNI_APPROVED_RELEASE_LOCK_SHA256` to the same lock digest.
4. Dispatch [publish.yml](../.github/workflows/publish.yml) manually on that main revision with
   the approved version and phase. Each phase requires environment review with administrator
   bypass disabled. The job reads Fabric artifacts with its own read permission, checks
   their build commit and hashes, and stages via OIDC. Stop if an artifact expires.

## Evidence to prepare before account configuration

Keep one release record with the following information. An empty field, inaccessible account setting or
unperformed check stays **NOT_VERIFIED**; a public registry 404 does not establish authority.

| Record | Required evidence |
| --- | --- |
| Candidate | Exact version, canonical commit/tree and qualified source identities |
| Approval binding | Fabric main commit, root tree and approved content lock digest |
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

## Account setup and publication window

After the complete candidate and its exact publication are approved:

1. Reconcile current registry state with the frozen candidate. Resolve a name/version collision before any
   upload; preserve already published bytes if resuming an interrupted release.
2. Have the authorized npm account establish the required package access and trusted publisher entries for
   the nine names. Record the actual fields and allowed publishing action. Configure this in the release
   window, after the matching workflow exists. The entries remain unverified until the supported checks and
   eventual publishing results establish what works.
3. Have the protected job verify the approved tarballs and their hashes, Fabric source identity and
   complete qualification record before upload. Do not rebuild or repack different bytes under the approval.
   W21 requires trusted publishing without a long-lived npm token.
4. Publish the eight native packages. Confirm all eight required name/version pairs and compare the downloaded
   registry tarballs with their approved hashes. Record registry integrity metadata separately.
5. Publish `hugr-omni` only after all eight native packages are available. Retain its publication result and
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

- **Prepared:** this procedure and the Fabric workflow identify the intended route.
- **Configured:** actual npm/workflow entries are recorded; configuration alone is not a successful publish.
- **Published:** all nine approved package versions and bytes are confirmed in the registry.
- **Release complete:** required post-publication smoke, Fabric tag evidence and the release record
  meet W21. Missing native-platform qualification or publisher authority keeps the full candidate partial.

[STAGE]: https://docs.npmjs.com/staged-publishing/
