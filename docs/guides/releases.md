# Validating and promoting a release

`release-cli` and `release-desktop` build artifacts. Their retained `publish` input must be false; true refuses before queries or builds and directs you to `release-promote`. Signing still happens in the producer before packing and hashing.

To sign Desktop only on macOS, use `release-desktop` with `sign_macos=true` and `publish=false`. The protected
`release` environment supplies `APPLE_CERTIFICATE_P12_BASE64`, `APPLE_CERTIFICATE_PASSWORD` and `APPLE_TEAM_ID`.
For notarization it prefers an App Store Connect team key supplied as `APPLE_API_KEY_P8_BASE64`,
`APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. It also accepts
`APPLE_ID` and `APPLE_APP_SPECIFIC_PASSWORD` when the API credentials are absent. `sign=true` still requests signing
on both macOS and Windows.
The signed macOS feed carries the update ZIPs for Apple Silicon and Intel. The separately notarized DMGs remain
available for installation, including for users moving from a Desktop build that could only announce updates.
Verify each signed DMG and exercise the updater from a build signed by the same Developer ID against the candidate
ZIP on an isolated CI feed before requesting publication. The production feed remains bound to the approved assets.
Add the exact reviewed release branch to the environment's deployment branch policy before a signed build. Run both
producers on that branch at the same frozen commit. For a CI-only Mac upgrade rehearsal, use
`mac_update_proof=true` with signing enabled. It produces an older signed fixture and a separate Mac-only feed
artifact for the rehearsal. The normal full release still requires the retained CLI producer snapshot.

Freeze the reviewed source on `release-X.Y.Z`. Start `release-cli` first; its `models` job acquires one catalog and retains `models-api.json` plus `models-inputs.json` in `models-dev-snapshot`. Start `release-desktop` with that CLI run ID in `cli_run`. Desktop verifies the source/version/lock/Bun identity, copies the same snapshot, and supplies its path and SHA256 to every bundled CLI build, including Windows guest CLIs. Release builds refuse a missing or different snapshot and never fall back to the mutable endpoint. Each target prints the catalog SHA256.

A rebuild on the same reviewed source/version can set `release-cli.models_run` to the original producer run. This requires its retained original artifact and validates its manifest; it does not fetch a replacement catalog. A changed source, version, lock or Bun version requires a new candidate identity. Run the distribution qualification and full test workflow on the exact candidate branch and SHA. Keep their successful run IDs and original artifacts. Validate the downloaded application and CLI in an isolated profile, and record the actual checks with the cut.

## Installed application and live services

For a Linux-only rehearsal, dispatch `installed-linux-rehearsal` on the reviewed commit or push that commit to the dedicated `rehearsal-linux` branch. It builds an unsigned `0.0.0` DEB with a fresh catalog snapshot, records its checksum and runs the same installed journey on a separate Ubuntu 22.04 runner. Keep `rehearsal.json` with the evidence. This workflow has no signing or publishing step and cannot satisfy release qualification.

The rehearsal normally runs against a scripted model. For an explicitly authorized free OpenRouter journey, select the reviewed branch in the manual dispatch, enable `live_provider` and enter the full commit SHA in `expected_sha`. Only the first attempt can start the live relay. It sends a fixed synthetic task, two tool definitions and validated synthetic results. The Desktop receives no provider key. The relay allows at most three requests, with a zero price limit and no fallback. This exercises real model decisions on filtered context. It does not evaluate the full Maestro prompt or direct provider integration.

After merging the reviewed commit into `dev`, dispatch `release-installed` on the frozen `release-X.Y.Z` branch. Supply the version and the successful `cli_run` and `desktop_run` IDs from that branch. The workflow checks the source, producer identities and macOS signing steps before installing the original packages in disposable runner profiles. It builds only the observation driver.

Review each `installed-*` artifact. Match `install.json` and `installed-journey/journey.json` to the expected source, installer digest, executable, platform and architecture. Require a passed journey covering first launch, the local server, the renderer policy header, folder selection and normal exit. An inaccessible native dialog leaves the journey incomplete. For the unsigned Windows distribution record the observed Authenticode status separately from functional results. On Windows, verify the permissions recorded for the fresh fallback directory, lock directory and file. This uses a disposable configured path and leaves automatic keychain failover untested. The separate `signed-update` job verifies the GitHub archive digests before extraction, checks the signed Apple Silicon DMG, exercises Lean and upgrades the published 0.3.9 installation from the original candidate ZIP on an isolated feed. Review the three JSON receipts in `lean-native-signed-desktop-<source SHA>-<attempt>` before promotion. A transfer failure or a digest mismatch leaves this check incomplete.

The installed Desktop checks open a disposable Git project with no Atlas store on macOS, Windows and Ubuntu 22.04. Verify that the snapshot records the fixture commit, the tracked file appears in **Code map**, and selecting the file opens its inspector. The Linux check installs the x64 Debian package after comparing its digest with the frozen Desktop feed. It exercises the production application under a virtual display.

After the Linux Atlas check, inspect `observations.delivery` in `journey.json` and `maestro-delivery.png`. The installed window opens a second disposable Git project, submits a Chat prompt to Maestro and calls a local MCP server over HTTP. The server issues a fresh receipt. The next model turn must receive it before requesting a write to `delivery.txt`. The observer checks the stored tool outcomes, file bytes, visible answer and unchanged history after a renderer reload on the same backend. It revokes the temporary project approval before quitting.

The three model turns are scripted on loopback. This checks the production Desktop, session and tool paths. It does not assess model judgment, external providers, delegated work, a full process restart or another operating system. Keep the live CLI checks separate.

The GNU Linux CLI packages use the portable Fabric addon and a static supervisor. The producer compares both archived files with the release build and checks their runtime requirements. The installed CLI job stays on Ubuntu 22.04 to exercise startup on an older glibc.

Enable `live_provider` for one synthetic task on the free OpenRouter route using the original Linux x64 archive. The job uses the repository's `OPENROUTER_API_KEY` only for that task. Check the archive digest and require a `PASS` in `provider.json` on the first attempt. A skipped job, unavailable provider or missing key leaves live acceptance open. This covers the named model and CLI route only. Retain the run links and scope alongside the release receipt.

Enable `live_mcp` to check the public OpenAI documentation MCP catalog from the same Linux CLI archive in a separate temporary project. Review `live-mcp.json` independently of the provider task. No provider credential is passed to this step. A successful catalog check covers tool discovery on that endpoint only.

## Promotion

Approve `VALIDATION.json` only after the producer has generated the final desktop feeds. Record the approved catalog's 64-character SHA256 in `modelsSnapshotSha256`; promotion verifies it against both producers' retained bytes and manifests. Each feed URL must point to an installer in the matching immutable `desktop-vX.Y.Z` release. The receipt records the original archives, tarballs, installers and final metadata by path, size and SHA256, with source/version/run identities and runtime validation. Changing a feed after approval invalidates the receipt.

`blockMapSize` can describe a blockmap embedded in an installer and does not require an adjacent `.blockmap` file. Sidecar files that are present remain part of the approved receipt and immutable assets. Metadata checks do not replace the original runtime validation of the installer.

Full test qualification retains its actual shard plan and a structured stability receipt for every E2E shard. Promotion requires every planned shard with clean first-attempt evidence. An unchanged shard may reuse an earlier clean receipt only with its exact input key and original run/attempt identity retained. An owned temporary flake baseline may permit diagnostic CI to finish as unstable; it never qualifies release or populates the clean-pass cache. New flakes, critical flakes and expired baselines fail CI. See [CI evidence and reproducible inputs](ci-evidence.md).

Run `release-promote` first with `publish=false`, then with the same inputs and `publish=true` after validation succeeds. Promotion downloads original producer artifacts, checks their receipt and every effective desktop URL against actual installer size/SHA512, and checks the current feed before creating tags or publishing packages. It never rebuilds or edits approved artifacts.

Existing npm packages are skipped only when their original tarball SRI matches. Existing annotated tags must bind the same source and receipt. Both versioned releases retain `models-api.json` and `models-inputs.json` with the approved `VALIDATION.json`, beyond the thirty-day producer artifact retention. Published versioned releases must have exactly the approved assets and digests; conflicting published bytes are not overwritten. A matching draft can finish uploading and be verified before publication.

The mutable `desktop-latest` release receives only update metadata. Its manifests name already verified versioned assets; old fixed-name payloads remain untouched for clients that already fetched legacy relative feeds. Before replacing metadata, promotion records and reads back a version/receipt floor in the release body. Preserve that marker and other release assets.

A crash between operating-system manifests can leave different valid versions visible. The same original receipt can complete the remaining metadata. A newer manifest or floor blocks an older retry; the same floor version with a different receipt also blocks. This is serialized official publication, not an atomic all-platform switch, continuous asset availability, or a CAS against manual external edits.

If an existing unmarked legacy feed is incomplete, stop and obtain release-owner repair guidance. A complete legacy feed can be adopted; a confirmed absent release can bootstrap with its floor before any manifest upload. Authentication, network, malformed metadata and missing artifact errors are failures, not permission to assume an empty release.

If original artifacts have expired, recover the original bytes and evidence under the release owner's process or choose a new reviewed cut. Do not rebuild the same published version, change an existing tag, transform an approved relative-feed receipt, or weaken identity checks. Older relative-feed candidates require a new producer run and validation before approval; immutable versions already published remain protected and may require a new version. Historical validation records remain historical evidence, not approval of a different metadata format.
